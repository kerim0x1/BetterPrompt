use crate::rewrite::{self, Effort, Engine, Language, Model, Target};
use crate::{
    claude, codex, reframe,
    research::{Research, Rewrite},
};
use std::{
    env,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};
use tokio::{
    io::{AsyncRead, AsyncReadExt, AsyncWriteExt},
    process::{Child, Command},
    sync::oneshot,
};

// Extra High takes about a minute for a short draft, so long drafts need more room.
fn timeout(effort: Effort) -> Duration {
    Duration::from_secs(match effort {
        Effort::Low | Effort::Medium | Effort::High => 120,
        Effort::XHigh | Effort::Max | Effort::Ultra => 300,
    })
}
const MAX_STREAM: u64 = 2 * 1024 * 1024;

fn directories() -> Vec<PathBuf> {
    let path = env::var_os("PATH").unwrap_or_default();
    let mut dirs: Vec<_> = env::split_paths(&path)
        .filter(|p| p.is_absolute())
        .collect();
    for (variable, dir) in [
        ("APPDATA", "npm"),
        ("LOCALAPPDATA", "Microsoft/WinGet/Links"),
        ("USERPROFILE", ".local/bin"),
        ("USERPROFILE", ".codex/bin"),
        ("USERPROFILE", ".cargo/bin"),
    ] {
        if let Some(base) = env::var_os(variable)
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
        {
            dirs.push(base.join(dir));
        }
    }

    dirs
}

fn find_binary(dirs: &[PathBuf], file: &str, npm: fn(&Path) -> Option<PathBuf>) -> Option<PathBuf> {
    // Use only native executables. Never send a prompt through a shell or .cmd shim.
    dirs.iter()
        .map(|dir| dir.join(file))
        .find(|path| path.is_file())
        .or_else(|| dirs.iter().find_map(|dir| npm(dir)))
}

fn codex_path(dirs: &[PathBuf]) -> Option<PathBuf> {
    find_binary(dirs, "codex.exe", codex::npm_executable)
}

fn claude_path(dirs: &[PathBuf]) -> Option<PathBuf> {
    find_binary(dirs, "claude.exe", claude::npm_executable)
}

pub fn availability() -> (bool, bool) {
    let dirs = directories();
    (codex_path(&dirs).is_some(), claude_path(&dirs).is_some())
}

fn command(
    model: Model,
    language: Language,
    target: Target,
    effort: Effort,
    research: bool,
) -> Result<Command, String> {
    let dirs = directories();
    let instructions = rewrite::instructions(language, effort, target, research);
    let engine = model.engine();
    match engine {
        Engine::Codex(id) => {
            let path = codex_path(&dirs).ok_or("missing")?;
            Ok(codex::command(&path, instructions, id, effort, research))
        }
        Engine::Claude(id) => {
            if effort == Effort::Ultra {
                return Err("effort".into());
            }
            let path = claude_path(&dirs).ok_or("missing")?;
            Ok(claude::command(&path, instructions, id, effort, research))
        }
    }
}

pub async fn run(
    prompt: String,
    model: Model,
    language: Language,
    target: Target,
    effort: Effort,
    research: bool,
    mut cancel: oneshot::Receiver<()>,
) -> Result<Rewrite, String> {
    if !matches!(cancel.try_recv(), Err(oneshot::error::TryRecvError::Empty)) {
        return Err("cancelled".into());
    }
    let work = tempfile::tempdir().map_err(|_| "failed")?;
    let mode = Research::for_draft(research, &prompt);
    let input = serde_json::json!({ "prompt": prompt }).to_string();
    let mut cmd = command(model, language, target, effort, mode.enabled())?;
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    let mut child = cmd
        .current_dir(work.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => "missing",
            _ => "failed",
        })?;

    let reason = tokio::select! {
        biased;
        _ = cancel => "cancelled",
        _ = tokio::time::sleep(timeout(effort)) => "timeout",
        result = exchange(&mut child, input.as_bytes(), model.engine(), mode) => return result.map(reframe::separate),
    };
    // Reap the native process before dropping its temporary working directory.
    let _ = child.kill().await;
    Err(reason.into())
}

async fn capture(stream: impl AsyncRead + Unpin) -> std::io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    stream.take(MAX_STREAM + 1).read_to_end(&mut bytes).await?;
    if bytes.len() as u64 > MAX_STREAM {
        return Err(std::io::Error::other("CLI output too large"));
    }
    Ok(bytes)
}

async fn exchange(
    child: &mut Child,
    input: &[u8],
    engine: Engine,
    mode: Research,
) -> Result<Rewrite, String> {
    let mut stdin = child.stdin.take().ok_or("failed")?;
    let stdout = child.stdout.take().ok_or("failed")?;
    let stderr = child.stderr.take().ok_or("failed")?;
    // Write and drain all three pipes concurrently. Dropping stdin signals EOF.
    let send = async move { stdin.write_all(input).await };
    let (status, sent, output, errors) =
        tokio::join!(child.wait(), send, capture(stdout), capture(stderr));

    let success = status.map_err(|_| "failed")?.success();
    let stdout = output.map_err(|_| "failed")?;
    let stderr = errors.unwrap_or_default();
    if success {
        sent.map_err(|_| "failed")?;
    }
    let (text, searched) = match engine {
        Engine::Claude(_) => claude::parse_result(&stdout, &stderr, success),
        Engine::Codex(_) if success && mode.enabled() => codex::parse_research(&stdout),
        Engine::Codex(_) if success => final_answer(&stdout).map(|answer| (answer, false)),
        Engine::Codex(_) => Err(error_code(&String::from_utf8_lossy(&stderr)).into()),
    }?;
    Ok(mode.finish(text, searched))
}

pub fn final_answer(bytes: &[u8]) -> Result<String, String> {
    let text = std::str::from_utf8(bytes)
        .map_err(|_| "failed")?
        .trim_start_matches('\u{feff}')
        .trim();
    if text.is_empty() {
        return Err("empty".into());
    }
    Ok(text.to_owned())
}

// stderr can echo the original prompt. Never log it or expose it to the UI.
pub fn error_code(stderr: &str) -> &'static str {
    let lower = stderr.to_ascii_lowercase();
    let detail = lower
        .rsplit_once("error:")
        .map_or(lower.as_str(), |(_, msg)| msg);
    let any = |markers: &[&str]| markers.iter().any(|&marker| detail.contains(marker));
    if any(&[
        "401",
        "unauthorized",
        "not logged in",
        "codex login",
        "claude auth login",
        "please run /login",
        "authentication_error",
        "log in again",
        "sign in again",
        "refresh token",
        "invalid api key",
        "incorrect api key",
        "authentication failed",
        "authentication required",
        "token expired",
    ]) {
        "auth"
    } else if any(&[
        "429",
        "usage limit",
        "hit your limit",
        "overloaded_error",
        "usage_limit",
        "rate limit",
        "rate_limit",
        "too many requests",
        "quota",
    ]) {
        "limit"
    } else if any(&[
        "reasoning effort",
        "reasoning_effort",
        "reasoning.effort",
        "unsupported effort",
        "effort level",
    ]) {
        "effort"
    } else if detail.contains("model")
        && any(&[
            "not supported",
            "unsupported",
            "does not exist",
            "not_found_error",
            "not found",
            "not available",
            "unavailable",
            "access",
            "invalid",
            "unknown",
        ])
    {
        "model"
    } else if any(&[
        "unknown option",
        "unexpected argument",
        "unrecognized option",
    ]) {
        "version"
    } else if any(&["timed out", "timeout"]) {
        "timeout"
    } else if any(&[
        "connection",
        "connect error",
        "failed to connect",
        "network",
        "error sending request",
        "stream disconnected",
        "dns",
        "502",
        "503",
        "504",
    ]) {
        "network"
    } else {
        "failed"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_ultra_on_claude_before_any_process_is_started() {
        assert_eq!(
            command(
                Model::Sonnet,
                Language::English,
                Target::Codex,
                Effort::Ultra,
                false
            )
            .unwrap_err(),
            "effort"
        );
    }

    #[test]
    fn finds_native_cli_before_npm_binary_without_using_shell_shims() {
        let root = tempfile::tempdir().unwrap();
        let dirs = [root.path().to_path_buf()];
        std::fs::write(root.path().join("claude.cmd"), b"").unwrap();
        assert_eq!(claude_path(&dirs), None);
        let npm = root
            .path()
            .join("node_modules/@anthropic-ai/claude-code/bin/claude.exe");
        std::fs::create_dir_all(npm.parent().unwrap()).unwrap();
        std::fs::write(&npm, b"").unwrap();
        assert_eq!(claude_path(&dirs), Some(npm));
        let path = root.path().join("claude.exe");
        std::fs::write(&path, b"").unwrap();
        assert_eq!(claude_path(&dirs), Some(path));
    }

    #[test]
    fn preserves_unicode_and_rejects_empty_or_invalid_results() {
        let text = "Keep the label “Öffnen” and 🐈.";
        let bytes = format!("\u{feff}\r\n{text}\r\n");
        assert_eq!(final_answer(bytes.as_bytes()).as_deref(), Ok(text));
        assert_eq!(final_answer(b"\t \n"), Err("empty".into()));
        assert_eq!(final_answer(&[0xFF]), Err("failed".into()));
    }

    #[tokio::test]
    async fn cancellation_prevents_starting_a_request() {
        let (sender, cancel) = oneshot::channel();
        sender.send(()).unwrap();
        let result = run(
            String::new(),
            Model::Astra,
            Language::English,
            Target::Codex,
            Effort::High,
            false,
            cancel,
        )
        .await;
        assert_eq!(result, Err("cancelled".into()));
    }

    #[test]
    fn classifies_final_error_instead_of_prompt_echo() {
        for (detail, code) in [
            ("network issue\nERROR: 401 Unauthorized", "auth"),
            ("You've hit your usage limit.", "limit"),
            ("Unsupported reasoning.effort value for model", "effort"),
            (
                "The 'abc' model is not supported with this account",
                "model",
            ),
            ("Stream disconnected before completion", "network"),
            ("Request timed out", "timeout"),
            ("Unexpected failure", "failed"),
        ] {
            assert_eq!(error_code(detail), code);
        }
    }
}
