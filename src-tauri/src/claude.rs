use crate::{cli, rewrite::Effort};
use serde::Deserialize;
use std::path::{Path, PathBuf};
use tokio::process::Command;

pub fn npm_executable(dir: &Path) -> Option<PathBuf> {
    let path = dir.join("node_modules/@anthropic-ai/claude-code/bin/claude.exe");
    path.is_file().then_some(path)
}

pub fn command(
    exe: &Path,
    instructions: String,
    model_id: &str,
    effort: Effort,
    research: bool,
) -> Command {
    let mut cmd = Command::new(exe);
    // Keep the existing Claude login. --bare would disable OAuth.
    cmd.env_remove("CLAUDE_CODE_EFFORT_LEVEL").args([
        "--print",
        "--output-format",
        "json",
        "--no-session-persistence",
        "--safe-mode",
        "--restricted",
        "--strict-mcp-config",
        "--disable-slash-commands",
    ]);
    if research {
        cmd.args(["--tools", "WebSearch", "--allowedTools", "WebSearch"])
            .env("CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION", "2");
    } else {
        cmd.args(["--tools", ""]);
    }
    cmd.args([
        "--disallowedTools",
        "mcp__*",
        "--permission-mode",
        "dontAsk",
        "--permission-prompts",
        "none",
        "--model",
        model_id,
        "--effort",
        effort.id(),
        "--system-prompt",
    ])
    .arg(instructions);
    cmd
}

#[derive(Deserialize)]
struct Response {
    #[serde(rename = "type")]
    kind: Option<String>,
    subtype: Option<String>,
    is_error: Option<bool>,
    stop_reason: Option<String>,
    result: Option<String>,
    #[serde(default)]
    usage: serde_json::Value,
    #[serde(default, rename = "modelUsage")]
    model_usage: serde_json::Value,
    api_error_status: Option<u16>,
    error: Option<serde_json::Value>,
    errors: Option<serde_json::Value>,
}

impl Response {
    fn searched(&self) -> bool {
        let positive = |count: &serde_json::Value| count.as_u64().is_some_and(|n| n > 0);
        positive(&self.usage["server_tool_use"]["web_search_requests"])
            || self.model_usage.as_object().is_some_and(|models| {
                models
                    .values()
                    .any(|model| positive(&model["webSearchRequests"]))
            })
    }
}

// A failed --print request can still return a JSON result or exit with status zero.
// Only a confirmed successful result may be displayed or copied.
pub fn parse_result(stdout: &[u8], stderr: &[u8], success: bool) -> Result<(String, bool), String> {
    let bytes = stdout.strip_prefix(b"\xef\xbb\xbf").unwrap_or(stdout);
    if let Ok(response) = serde_json::from_slice::<Response>(bytes) {
        if success
            && response.kind.as_deref() == Some("result")
            && response.subtype.as_deref() == Some("success")
            && response.is_error == Some(false)
        {
            // A successful CLI invocation can still end at the model's limit.
            if matches!(
                response.stop_reason.as_deref(),
                Some("max_tokens" | "model_context_window_exceeded")
            ) {
                return Err("incomplete".into());
            }
            let text = cli::final_answer(response.result.as_deref().unwrap_or("").as_bytes())?;
            return Ok((text, response.searched()));
        }
        let status = match response.api_error_status {
            Some(401) => Some("auth"),
            Some(429 | 529) => Some("limit"),
            Some(500..=599) => Some("network"),
            _ => None,
        };
        if let Some(code) = status {
            return Err(code.into());
        }
        let details = [
            response.result,
            response.error.map(|detail| detail.to_string()),
            response.errors.map(|detail| detail.to_string()),
        ];
        for detail in details.iter().flatten() {
            let code = cli::error_code(detail);
            if code != "failed" {
                return Err(code.into());
            }
        }
    } else if !success {
        let code = cli::error_code(&String::from_utf8_lossy(stdout));
        if code != "failed" {
            return Err(code.into());
        }
    }
    Err(cli::error_code(&String::from_utf8_lossy(stderr)).into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rewrite::{Language, Model, Target};

    #[test]
    fn passes_only_the_selected_version_to_claude() {
        for id in [
            "claude-fable-5-2",
            "claude-opus-5-6",
            "claude-sonnet-5-6",
            "claude-opus-5-5",
            "claude-sonnet-5-5",
        ] {
            let model: Model = serde_json::from_value(serde_json::json!(id)).unwrap();
            let crate::rewrite::Engine::Claude(model_id) = model.engine() else {
                panic!("Unexpected CLI for {id}");
            };
            let cmd = command(
                Path::new("claude.exe"),
                String::new(),
                model_id,
                Effort::High,
                false,
            );
            let args: Vec<_> = cmd
                .as_std()
                .get_args()
                .map(|arg| arg.to_str().unwrap())
                .collect();
            let models: Vec<_> = args
                .windows(2)
                .filter(|pair| pair[0] == "--model")
                .map(|pair| pair[1])
                .collect();
            assert_eq!(models, [id]);
        }
        for old in [
            "opus",
            "sonnet",
            "fable",
            "claude-opus",
            "claude-sonnet",
            "claude-fable",
            "claude-haiku",
        ] {
            assert!(serde_json::from_value::<Model>(serde_json::json!(old)).is_err());
        }
    }

    #[test]
    fn plain_text_generation_has_no_tools_or_interactive_prompts() {
        for id in ["low", "medium", "high", "xhigh", "max"] {
            let effort: Effort = serde_json::from_value(serde_json::json!(id)).unwrap();
            let cmd = command(
                Path::new("claude.exe"),
                "Rewrite.".into(),
                "claude-sonnet-5-5",
                effort,
                false,
            );
            let args: Vec<_> = cmd
                .as_std()
                .get_args()
                .map(|arg| arg.to_str().unwrap())
                .collect();
            for pair in [
                ["--model", "claude-sonnet-5-5"],
                ["--effort", id],
                ["--system-prompt", "Rewrite."],
                ["--tools", ""],
                ["--output-format", "json"],
                ["--permission-prompts", "none"],
            ] {
                assert!(args.windows(2).any(|p| p == pair));
            }
            for flag in [
                "--print",
                "--no-session-persistence",
                "--safe-mode",
                "--restricted",
                "--strict-mcp-config",
            ] {
                assert!(args.contains(&flag));
            }
            assert!(!args.contains(&"--bare"));
            assert!(!args.contains(&"--allowedTools"));
            assert!(!args.contains(&"WebSearch"));
            assert!(!cmd
                .as_std()
                .get_envs()
                .any(|(key, _)| key == "CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION"));
        }
    }

    #[test]
    fn research_allows_only_web_search_and_limits_requests() {
        let cmd = command(
            Path::new("claude.exe"),
            "Rewrite.".into(),
            "claude-sonnet-5-5",
            Effort::High,
            true,
        );
        let args: Vec<_> = cmd
            .as_std()
            .get_args()
            .map(|arg| arg.to_str().unwrap())
            .collect();
        let tools = ["--tools", "WebSearch", "--allowedTools", "WebSearch"];
        assert!(args.windows(4).any(|p| p == tools));
        for pair in [
            ["--disallowedTools", "mcp__*"],
            ["--permission-mode", "dontAsk"],
            ["--permission-prompts", "none"],
        ] {
            assert!(args.windows(2).any(|p| p == pair));
        }
        for flag in [
            "--safe-mode",
            "--restricted",
            "--strict-mcp-config",
            "--disable-slash-commands",
        ] {
            assert!(args.contains(&flag));
        }
        assert!(!args.contains(&"--bare"));
        assert!(cmd.as_std().get_envs().any(|(key, value)| {
            key == "CLAUDE_CODE_MAX_WEB_SEARCHES_PER_SESSION"
                && value == Some(std::ffi::OsStr::new("2"))
        }));
    }

    #[test]
    fn extracts_only_successful_text() {
        let ok = r#"{"type":"result","subtype":"success","is_error":false,"result":"  Öffnen 🐾\n","session_id":"private"}"#;
        assert_eq!(
            parse_result(ok.as_bytes(), b"", true),
            Ok(("Öffnen 🐾".into(), false))
        );
        assert_eq!(
            parse_result(ok.as_bytes(), b"", false),
            Err("failed".into())
        );
        let empty = br#"{"type":"result","subtype":"success","is_error":false,"result":" "}"#;
        assert_eq!(parse_result(empty, b"", true), Err("empty".into()));
        for invalid in [r#"{"result":"private"}"#, "not json", ""] {
            assert_eq!(
                parse_result(invalid.as_bytes(), b"", true),
                Err("failed".into())
            );
        }
    }

    #[test]
    fn reports_search_only_for_positive_usage_counters() {
        use serde_json::json;
        for (mut body, searched) in [
            (
                json!({"usage": {"server_tool_use": {"web_search_requests": 1}}}),
                true,
            ),
            (
                json!({"modelUsage": {
                    "a": {"webSearchRequests": 0}, "b": {"webSearchRequests": 2}
                }}),
                true,
            ),
            (
                json!({
                    "usage": {"server_tool_use": {
                        "web_search_requests": 0, "web_fetch_requests": 1
                    }},
                    "modelUsage": {"a": {"webSearchRequests": 0}},
                    "webSearchRequests": 1,
                    "tools": ["WebSearch"]
                }),
                false,
            ),
            (
                json!({
                    "usage": {"server_tool_use": {"web_search_requests": "1"}},
                    "modelUsage": {"a": {"webSearchRequests": -1}}
                }),
                false,
            ),
        ] {
            body["type"] = json!("result");
            body["subtype"] = json!("success");
            body["is_error"] = json!(false);
            body["result"] = json!("WebSearch");
            assert_eq!(
                parse_result(body.to_string().as_bytes(), b"", true),
                Ok(("WebSearch".into(), searched))
            );
        }
    }

    #[test]
    fn never_returns_a_known_partial_rewrite() {
        for reason in ["max_tokens", "model_context_window_exceeded", "end_turn"] {
            let body = serde_json::json!({
                "type": "result", "subtype": "success", "is_error": false,
                "stop_reason": reason, "result": "Text"
            })
            .to_string();
            let parsed = parse_result(body.as_bytes(), b"", true);
            if reason == "end_turn" {
                assert_eq!(parsed, Ok(("Text".into(), false)));
            } else {
                assert_eq!(parsed.unwrap_err(), "incomplete");
            }
        }
    }

    #[test]
    fn reports_only_safe_error_codes() {
        for (body, code) in [
            (
                r#"{"type":"result","subtype":"success","is_error":true,"result":"Please run /login"}"#,
                "auth",
            ),
            (r#"{"api_error_status":429,"result":"private"}"#, "limit"),
            (r#"{"errors":["Model is not supported"]}"#, "model"),
            (r#"{"error":{"type":"authentication_error"}}"#, "auth"),
            (r#"{"api_error_status":503}"#, "network"),
        ] {
            for exit_ok in [true, false] {
                assert_eq!(
                    parse_result(body.as_bytes(), b"", exit_ok),
                    Err(code.into())
                );
            }
        }
        assert_eq!(
            parse_result(b"", b"error: unknown option '--restricted'", false),
            Err("version".into())
        );
    }

    #[tokio::test]
    #[ignore = "Uses one request on the local Claude account"]
    async fn live_sonnet_for_codex() {
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let text = cli::run(
            "In src/cart.ts wird der Rabatt auch auf den Versand angewendet. 100 € Waren, 5 € Versand, 10 % Rabatt sollen 95 € ergeben. Bitte keine neuen Bibliotheken.".into(),
            Model::Sonnet, Language::English, Target::Codex, Effort::High, false, rx,
        ).await.unwrap().text;
        println!("{text}");
        assert!(text.contains("src/cart.ts") && text.contains("95") && text.contains("100"));
        assert!(!text.contains("German") && !text.contains("<<<BP_SOURCES>>>"));
        assert!(text.contains("shipping") && text.contains("discount"));
    }
}
