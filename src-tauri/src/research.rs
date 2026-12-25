use serde::Serialize;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Research {
    Off,
    Protected,
    Unconfirmed,
    Used,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Rewrite {
    pub text: String,
    pub research: Research,
    pub sources: Vec<String>,
    pub reframe: Option<crate::reframe::Reframe>,
}

impl Research {
    pub fn for_draft(requested: bool, draft: &str) -> Self {
        if !requested {
            Self::Off
        } else if avoid_search(draft) {
            Self::Protected
        } else {
            Self::Unconfirmed
        }
    }

    pub fn enabled(self) -> bool {
        self == Self::Unconfirmed
    }

    pub fn finish(self, text: String, searched: bool) -> Rewrite {
        let research = if self.enabled() && searched {
            Self::Used
        } else {
            self
        };
        let (text, sources) = if self.enabled() {
            split_sources(text)
        } else {
            (text, Vec::new())
        };
        Rewrite {
            text,
            research,
            sources: if research == Self::Used {
                sources
            } else {
                Vec::new()
            },
            reframe: None,
        }
    }
}

// A conservative local backstop for obvious secrets and explicit opt-outs.
// This does not replace the user's switch or the ban on private search queries.
fn avoid_search(draft: &str) -> bool {
    let lower = draft.to_lowercase();
    let markers = [
        "keine websuche",
        "ohne websuche",
        "ohne webrecherche",
        "keine recherche",
        "ohne recherche",
        "keine online-recherche",
        "ohne online-recherche",
        "ohne internetsuche",
        "keine internetsuche",
        "nicht recherchieren",
        "ohne internet",
        "nicht im web",
        "keine onlinerecherche",
        "keine webrecherche",
        "keine internetrecherche",
        "nicht im internet",
        "nicht online suchen",
        "don't browse",
        "do not browse",
        "don't use the web",
        "do not use the web",
        "do not use web",
        "no web research",
        "no browsing",
        "without browsing",
        "don't search",
        "do not search",
        "no web search",
        "no internet",
        "without web search",
        "no external search",
        "never browse",
        "vertraulich",
        "confidential",
        "private key-----",
        "authorization: bearer ",
        "password=",
        "password:",
        "passwort:",
        "passwort=",
        "api_key=",
        "api-key:",
        "access_token=",
        "token=",
        "x-api-key",
        "<<<bp_sources>>>",
        "sk-proj-",
        "sk-ant-",
        "github_pat_",
        "ghp_",
    ];
    markers.iter().any(|marker| lower.contains(marker))
        || lower.split_whitespace().any(|word| {
            let token = word.trim_matches(|c: char| !c.is_ascii_alphanumeric());
            (token.len() >= 32 && token.bytes().all(|c| c.is_ascii_hexdigit()))
                || (token.starts_with("sk-") && token.len() >= 22)
                || (token.starts_with("eyj") && token.matches('.').count() == 2)
                || token
                    .split_once('@')
                    .is_some_and(|(local, host)| !local.is_empty() && host.contains('.'))
        })
}

// Only the app's reserved trailing evidence block is metadata. Never strip
// source URLs, inline code, headings or paragraphs from the user's prompt.
fn split_sources(text: String) -> (String, Vec<String>) {
    let Some((prompt, block)) = text.rsplit_once("\n<<<BP_SOURCES>>>") else {
        return (text, vec![]);
    };
    if prompt.trim().is_empty() || !block.starts_with(['\n', '\r']) {
        return (text, vec![]);
    }
    let mut sources = Vec::new();
    for line in block.lines().map(str::trim).filter(|line| !line.is_empty()) {
        // Accept plain HTTPS source lines and the Markdown links some CLIs emit.
        let raw = line.trim_start_matches(['-', '*', ' ']);
        let raw = raw
            .split_once("](")
            .and_then(|(_, url)| url.strip_suffix(')'))
            .unwrap_or(raw);
        let raw = raw.trim_matches(['<', '>']);
        if raw.len() > 2048 || raw.chars().any(|c| c.is_control() || c.is_whitespace()) {
            continue;
        }
        let Ok(url) = tauri::Url::parse(raw) else {
            continue;
        };
        if url.scheme() != "https"
            || url.host_str().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || sources.contains(&url.to_string())
        {
            continue;
        }
        sources.push(url.to_string());
        if sources.len() == 4 {
            break;
        }
    }
    (prompt.trim_end().to_owned(), sources)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_must_be_enabled_and_confirmed_independently() {
        let draft = "Licht in der Nacht soll weicher wirken";
        let mode = Research::for_draft(true, draft);
        assert!(mode.enabled());
        let reply = "One.\n\nTwo.\n<<<BP_SOURCES>>>\nhttps://example.org/ref";
        let unconfirmed = mode.finish(reply.into(), false);
        assert_eq!(unconfirmed.research, Research::Unconfirmed);
        assert_eq!(unconfirmed.text, "One.\n\nTwo.");
        assert!(unconfirmed.sources.is_empty());
        let off = Research::for_draft(false, draft).finish(reply.into(), true);
        assert_eq!(off.research, Research::Off);
        assert_eq!(off.text, reply);
        assert_eq!(mode.finish("Text".into(), true).research, Research::Used);
    }

    #[test]
    fn web_research_is_skipped_for_explicit_opt_out_and_recognizable_secrets() {
        for input in [
            "Bitte OHNE Websuche überarbeiten",
            "Do not browse. Edit this.",
            "vertraulich: Notizen",
            "Betrifft anna@example.org",
            "AUTHORIZATION: Bearer abc",
            "Code 1234567890abcdef1234567890abcdef",
            "token=abc",
        ] {
            assert_eq!(Research::for_draft(true, input), Research::Protected);
        }
    }

    #[test]
    fn keeps_literal_references_separate_from_search_sources() {
        let prompt = "Use https://example.net as supplied.\r\n\r\nSources:\r\nKeep this.";
        let text = format!("{prompt}\r\n\r\n<<<BP_SOURCES>>>\r\nhttps://example.org/1\r\n- [Guide](https://example.org/2)\nhttps://example.org/1\nfile:///private\njavascript:bad\nhttps://u:p@example.org/");
        let reply = Research::Unconfirmed.finish(text, true);
        assert_eq!(reply.text, prompt);
        assert_eq!(
            reply.sources,
            ["https://example.org/1", "https://example.org/2"]
        );
    }
}
