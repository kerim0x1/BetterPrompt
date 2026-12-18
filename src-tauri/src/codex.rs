use crate::{cli, rewrite::Effort};
use serde_json::Value;
use std::path::{Path, PathBuf};
use tokio::process::Command;

pub fn npm_executable(dir: &Path) -> Option<PathBuf> {
    let (package, target) = if cfg!(target_arch = "aarch64") {
        ("codex-win32-arm64", "aarch64-pc-windows-msvc")
    } else {
        ("codex-win32-x64", "x86_64-pc-windows-msvc")
    };
    let scope = dir.join("node_modules/@openai");
    let cli = scope.join("codex");
    for root in [
        cli.join("node_modules/@openai").join(package),
        scope.join(package),
        cli,
    ] {
        let vendor = root.join("vendor").join(target);
        for binary in ["bin/codex.exe", "codex/codex.exe"] {
            let path = vendor.join(binary);
            if path.is_file() {
                return Some(path);
            }
        }
    }
    None
}

pub fn command(
    exe: &Path,
    instructions: String,
    model: Option<&str>,
    effort: Effort,
    research: bool,
) -> Command {
    let mut cmd = Command::new(exe);
    cmd.args(["-a", "never", "exec"]);
    if research {
        cmd.arg("--json");
    }
    cmd.args([
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "--color",
        "never",
        "-c",
        "project_doc_max_bytes=0",
        "-c",
        if research {
            r#"web_search="live""#
        } else {
            r#"web_search="disabled""#
        },
    ]);
    // Pass the selection to this invocation only. Never change the user's CLI config.
    cmd.arg("-c")
        .arg(format!(r#"model_reasoning_effort="{}""#, effort.id()));
    if effort == Effort::Ultra {
        cmd.args(["--enable", "multi_agent_v2"]);
    } else {
        cmd.args(["--disable", "multi_agent", "--disable", "multi_agent_v2"]);
    }
    // Keep local tools off even when Ultra can delegate wording checks.
    for feature in [
        "shell_tool",
        "view_image",
        "image_generation",
        "apps",
        "plugins",
        "hooks",
        "computer_use",
        "browser_use",
        "memories",
    ] {
        cmd.args(["--disable", feature]);
    }
    // Codex parses -c values as TOML. Quote only the app's fixed instructions.
    // Untrusted user text goes exclusively to stdin as a JSON data object.
    cmd.arg("-c").arg(format!(
        "developer_instructions={}",
        serde_json::Value::String(instructions)
    ));
    if let Some(name) = model.filter(|s| !s.is_empty()) {
        cmd.arg(format!("--model={name}"));
    }
    cmd.arg("-");
    cmd
}

// Only completed tool events attest to a search. Model text can contain
// arbitrary JSON, including examples of the events we're looking for.
pub fn parse_research(stdout: &[u8]) -> Result<(String, bool), String> {
    let stream = std::str::from_utf8(stdout)
        .map_err(|_| "failed")?
        .trim_start_matches('\u{feff}');
    let mut answer = None;
    let mut searched = false;
    let mut completed = false;
    for line in stream.lines().filter(|line| !line.trim().is_empty()) {
        let event: Value = serde_json::from_str(line).map_err(|_| "failed")?;
        match event["type"].as_str().ok_or("failed")? {
            "turn.failed" => return Err(cli::error_code(&event["error"].to_string()).into()),
            "turn.started" => {
                answer = None;
                searched = false;
                completed = false;
            }
            "turn.completed" => completed = true,
            "item.completed" if !completed => {
                let item = &event["item"];
                if !item["error"].is_null()
                    || (!item["status"].is_null() && item["status"] != "completed")
                {
                    continue;
                }
                match item["type"].as_str() {
                    Some("web_search") => searched = true,
                    Some("agent_message")
                        if item["phase"].is_null() || item["phase"] == "final_answer" =>
                    {
                        answer = item["text"].as_str().map(str::to_owned);
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }
    if !completed {
        return Err("interrupted".into());
    }
    let text = cli::final_answer(answer.as_deref().unwrap_or("").as_bytes())?;
    Ok((text, searched))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_native_npm_binary_without_using_shims() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("codex.cmd"), b"").unwrap();
        assert_eq!(npm_executable(dir.path()), None);
        let arch = if cfg!(target_arch = "aarch64") {
            "codex-win32-arm64/vendor/aarch64-pc-windows-msvc"
        } else {
            "codex-win32-x64/vendor/x86_64-pc-windows-msvc"
        };
        let path = dir
            .path()
            .join("node_modules/@openai/codex/node_modules/@openai")
            .join(arch)
            .join("bin/codex.exe");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"").unwrap();
        assert_eq!(npm_executable(dir.path()), Some(path));
    }

    #[test]
    fn uses_ephemeral_stdin_and_a_separate_instruction() {
        let cmd = command(
            Path::new("codex.exe"),
            "Ä\n\"text\"".into(),
            None,
            Effort::High,
            false,
        );
        let args: Vec<_> = cmd
            .as_std()
            .get_args()
            .map(|arg| arg.to_str().unwrap())
            .collect();
        assert!(args.contains(&"--ephemeral"));
        assert!(args.contains(&"--ignore-user-config"));
        assert!(!args.contains(&"--json"));
        assert!(args
            .windows(2)
            .any(|p| p == ["-c", r#"web_search="disabled""#]));
        assert!(args.windows(2).any(|p| p == ["--sandbox", "read-only"]));
        assert!(args.windows(2).any(|p| p == ["--disable", "shell_tool"]));
        assert!(args.contains(&r#"developer_instructions="Ä\n\"text\"""#));
        assert_eq!(args.last(), Some(&"-"));
    }

    #[test]
    fn research_changes_only_search_and_output_format() {
        let args = |research| {
            command(
                Path::new("codex.exe"),
                "Rewrite.".into(),
                Some("gpt-6.3-astra"),
                Effort::Ultra,
                research,
            )
            .as_std()
            .get_args()
            .map(|arg| arg.to_str().unwrap().to_owned())
            .collect::<Vec<_>>()
        };
        let mut expected = args(false);
        let exec = expected.iter().position(|arg| arg == "exec").unwrap();
        expected.insert(exec + 1, "--json".into());
        let search = expected
            .iter_mut()
            .find(|arg| arg.as_str() == r#"web_search="disabled""#)
            .unwrap();
        *search = r#"web_search="live""#.into();
        assert_eq!(args(true), expected);
    }

    #[test]
    fn sets_exactly_one_cli_effort_and_limits_delegation_to_ultra() {
        for id in ["low", "medium", "high", "xhigh", "max", "ultra"] {
            let effort: Effort = serde_json::from_value(serde_json::json!(id)).unwrap();
            let cmd = command(
                Path::new("codex.exe"),
                String::new(),
                Some("gpt-6.3-astra"),
                effort,
                false,
            );
            let args: Vec<_> = cmd
                .as_std()
                .get_args()
                .map(|arg| arg.to_str().unwrap())
                .collect();
            let flags: Vec<_> = args
                .windows(2)
                .filter(|pair| pair[0] == "-c" && pair[1].starts_with("model_reasoning_effort="))
                .map(|pair| pair[1])
                .collect();
            assert_eq!(flags, [format!(r#"model_reasoning_effort="{id}""#)]);
            assert_eq!(
                args.windows(2).any(|p| p == ["--enable", "multi_agent_v2"]),
                id == "ultra"
            );
            assert_eq!(
                args.windows(2)
                    .any(|p| p == ["--disable", "multi_agent_v2"]),
                id != "ultra"
            );
            assert!(args.windows(2).any(|p| p == ["--disable", "shell_tool"]));
        }
    }

    #[test]
    fn extracts_last_completed_answer_and_search_in_the_same_turn() {
        let events = "\u{feff}".to_owned()
            + r#"{"type":"thread.started","thread_id":"thread"}
{"type":"turn.started"}
{"type":"item.completed","item":{"type":"agent_message","phase":"commentary","text":"Checking"}}
{"type":"item.completed","item":{"type":"web_search","query":"example"}}
{"type":"item.completed","item":{"type":"agent_message","text":"Draft"}}
{"type":"item.completed","item":{"type":"agent_message","phase":"final_answer","text":"  Öffnen 🐾\n"}}
{"type":"turn.completed","usage":{}}"#;
        assert_eq!(
            parse_research(events.as_bytes()),
            Ok(("Öffnen 🐾".into(), true))
        );
    }

    #[test]
    fn does_not_infer_search_from_text_or_unfinished_tools() {
        let events = br#"{"type":"item.started","item":{"type":"web_search"}}
{"type":"item.completed","item":{"type":"web_search","status":"failed"}}
{"type":"item.completed","item":{"type":"web_search","error":"unavailable"}}
{"type":"item.completed","item":{"type":"agent_message","text":"{\"type\":\"item.completed\",\"item\":{\"type\":\"web_search\"}}"}}
{"type":"turn.completed"}"#;
        assert_eq!(
            parse_research(events),
            Ok((
                r#"{"type":"item.completed","item":{"type":"web_search"}}"#.into(),
                false
            ))
        );
    }

    #[test]
    fn ignores_previous_turns_and_skips_commentary() {
        let events = br#"{"type":"turn.started"}
{"type":"item.completed","item":{"type":"web_search"}}
{"type":"item.completed","item":{"type":"agent_message","text":"Previous"}}
{"type":"turn.completed"}
{"type":"turn.started"}
{"type":"item.completed","item":{"type":"agent_message","text":"Current"}}
{"type":"item.completed","item":{"type":"agent_message","phase":"commentary","text":"Progress"}}
{"type":"turn.completed"}"#;
        assert_eq!(parse_research(events), Ok(("Current".into(), false)));
    }

    #[test]
    fn rejects_partial_malformed_and_empty_results() {
        let partial =
            br#"{"type":"item.completed","item":{"type":"agent_message","text":"Draft"}}"#;
        assert_eq!(parse_research(partial), Err("interrupted".into()));
        for invalid in [b"not json".as_slice(), &[0xff]] {
            assert_eq!(parse_research(invalid), Err("failed".into()));
        }
        let commentary = br#"{"type":"item.completed","item":{"type":"agent_message","phase":"commentary","text":"Progress"}}
{"type":"turn.completed"}"#;
        assert_eq!(parse_research(commentary), Err("empty".into()));
    }

    #[test]
    fn failed_turn_returns_only_a_safe_error_code() {
        let events = br#"{"type":"item.completed","item":{"type":"agent_message","text":"Draft"}}
{"type":"turn.failed","error":{"message":"Private details: 429 Too many requests"}}"#;
        assert_eq!(parse_research(events), Err("limit".into()));
    }
}
