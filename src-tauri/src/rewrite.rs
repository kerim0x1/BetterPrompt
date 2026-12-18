use serde::Deserialize;

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Effort {
    Low,
    Medium,
    High,
    XHigh,
    Max,
    Ultra,
}

impl Effort {
    pub fn id(self) -> &'static str {
        match self {
            Self::Low => "low",
            Self::Medium => "medium",
            Self::High => "high",
            Self::XHigh => "xhigh",
            Self::Max => "max",
            Self::Ultra => "ultra",
        }
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    English,
    German,
    Original,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Target {
    Codex,
    Claude,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Engine {
    Codex(Option<&'static str>),
    Claude(&'static str),
}

#[derive(Clone, Copy, Deserialize)]
pub enum Model {
    #[serde(rename = "gpt-6.3-astra")]
    Astra,
    #[serde(rename = "gpt-6.2-sol")]
    Sol,
    #[serde(rename = "default")]
    Default,
    #[serde(rename = "claude-fable-5-2")]
    Fable,
    #[serde(rename = "claude-opus-5-5")]
    Opus,
    #[serde(rename = "claude-sonnet-5-5")]
    Sonnet,
}

impl Model {
    pub fn engine(self) -> Engine {
        match self {
            Self::Astra => Engine::Codex(Some("gpt-6.3-astra")),
            Self::Sol => Engine::Codex(Some("gpt-6.2-sol")),
            Self::Default => Engine::Codex(None),
            Self::Fable => Engine::Claude("claude-fable-5-2"),
            Self::Opus => Engine::Claude("claude-opus-5-5"),
            Self::Sonnet => Engine::Claude("claude-sonnet-5-5"),
        }
    }
}

pub fn instructions(language: Language, effort: Effort, target: Target, research: bool) -> String {
    let language = match language {
        Language::English => "English",
        Language::German => "German",
        Language::Original => "the language of the source prompt",
    };
    let review = "Only if helpful, you may ask Codex subagents to check this rewrite for omissions, changed meaning or unsupported additions. Never delegate the underlying task.";
    let tools = match (research, effort) {
        (true, Effort::Ultra) => format!("{review}\n\n{}", include_str!("research.txt").trim()),
        (true, _) => include_str!("research.txt").trim().to_owned(),
        (false, Effort::Ultra) => format!("{review} Do not search the web or use other tools."),
        (false, _) => {
            "Do not call tools. Use established domain knowledge without browsing.".to_owned()
        }
    };
    let output = if research {
        "If you used web search, after the complete prompt add a separate line containing exactly <<<BP_SOURCES>>> and then up to four relevant HTTPS source URLs from the actual search results, one per line. This separate block is for the app to display outside the copyable prompt. If you did not use web search, return just the prompt."
    } else {
        "Return only the finished prompt."
    };
    // The target only influences the rewrite. The model alone selects the CLI.
    let guidance = match target {
        Target::Codex => include_str!("codex-target.txt"),
        Target::Claude => include_str!("claude-target.txt"),
    };
    include_str!("rewrite.txt")
        .trim()
        .replace("{language}", language)
        .replace("{tools}", &tools)
        .replace("{output}", output)
        .replace("{guidance}", guidance.trim())
}

pub fn validate(draft: &str) -> Result<&str, &'static str> {
    let prompt = draft.trim();
    if prompt.is_empty() {
        Err("emptyInput")
    } else if prompt.encode_utf16().count() > 32_000 {
        Err("tooLong")
    } else {
        Ok(prompt)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_match_the_textarea_utf16_count() {
        assert_eq!(validate(" \n\t "), Err("emptyInput"));
        assert_eq!(validate("  Grüße! \r\n"), Ok("Grüße!"));
        assert!(validate(&"🌱".repeat(16_000)).is_ok());
        assert_eq!(validate(&"🌱".repeat(16_001)), Err("tooLong"));
    }

    #[test]
    fn no_user_supplied_model_or_instruction() {
        assert!(serde_json::from_str::<Model>(r#""--config""#).is_err());
        assert!(serde_json::from_str::<Effort>(r#""high --model=other""#).is_err());
        assert!(serde_json::from_str::<Target>(r#""--system-prompt""#).is_err());
        assert!(
            instructions(Language::English, Effort::High, Target::Codex, true)
                .contains("in English.")
        );
        assert!(
            instructions(Language::German, Effort::Low, Target::Claude, true)
                .contains("in German.")
        );
        assert!(
            instructions(Language::Original, Effort::Max, Target::Claude, true)
                .contains("language of the source")
        );
        assert!(
            instructions(Language::English, Effort::High, Target::Codex, false)
                .contains("Do not call tools")
        );
        assert!(
            instructions(Language::English, Effort::Ultra, Target::Claude, true)
                .contains("Never delegate the underlying task")
        );
    }

    #[test]
    fn every_profile_prioritizes_coverage_and_checks_the_rewrite() {
        for target in [Target::Codex, Target::Claude] {
            for language in [Language::German, Language::English, Language::Original] {
                for effort in [
                    Effort::Low,
                    Effort::Medium,
                    Effort::High,
                    Effort::XHigh,
                    Effort::Max,
                    Effort::Ultra,
                ] {
                    let prompt = instructions(language, effort, target, true);
                    assert!(prompt.contains("built-in web search"));
                    assert!(prompt.contains("<<<BP_SOURCES>>>"));
                    let offline = instructions(language, effort, target, false);
                    assert!(!offline.contains("built-in web search"));
                    assert!(!offline.contains("<<<BP_SOURCES>>>"));
                    assert!(offline.contains("established terminology"));
                    assert!(prompt.contains("Expand each point into concrete instructions"));
                    assert!(prompt.contains("clause by clause"));
                    assert!(prompt.contains("remove unsupported additions"));
                    assert!(!prompt.contains("as short as"));
                }
            }
        }
    }

    #[test]
    fn model_selects_one_engine_and_target_selects_only_the_profile() {
        for (id, engine) in [
            ("gpt-6.3-astra", Engine::Codex(Some("gpt-6.3-astra"))),
            ("gpt-6.2-sol", Engine::Codex(Some("gpt-6.2-sol"))),
            ("default", Engine::Codex(None)),
            ("claude-fable-5-2", Engine::Claude("claude-fable-5-2")),
            ("claude-opus-5-5", Engine::Claude("claude-opus-5-5")),
            ("claude-sonnet-5-5", Engine::Claude("claude-sonnet-5-5")),
        ] {
            let model: Model = serde_json::from_value(serde_json::json!(id)).unwrap();
            assert_eq!(model.engine(), engine);
        }
        let codex = instructions(Language::English, Effort::High, Target::Codex, true);
        let claude = instructions(Language::English, Effort::High, Target::Claude, true);
        assert!(codex.contains("For Codex") && !codex.contains("For Claude Code"));
        assert!(claude.contains("For Claude Code") && !claude.contains("For Codex"));
        for prompt in [codex, claude] {
            assert!(!prompt.contains('{'));
            assert!(prompt.contains("continuous prose"));
            assert!(prompt.contains("Never perform the task"));
        }
    }

    #[tokio::test]
    #[ignore = "Uses one request on the local Codex account"]
    async fn live_english_rewrite() {
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let output = crate::cli::run(
            "äh schreib dem Team bitte auf deutsch eine kurze E-Mail zur Verschiebung von Projekt Grün vom 12. auf den 15. März, nee 16. März, ohne Grund zu nennen".into(),
            Model::Astra,
            Language::English,
            Target::Claude,
            Effort::High,
            false,
            rx,
        )
        .await
        .unwrap().text;
        println!("{output}");
        assert!(output.contains("16") && output.contains("12") && !output.contains("15"));
        assert!(output.contains("Grün") && output.contains("German"));
        assert!(!output.contains("<<<BP_SOURCES>>>"));
        assert!(output.to_lowercase().contains("reason"));
    }

    // Same multipart input on both providers. Check stable literals here.
    // Read the result with --nocapture to verify the relationships between
    // preserving the current page, resetting it and leaving reload undecided.
    async fn detailed_orders(model: Model, target: Target) {
        let draft = "Äh, in src/orders/History.tsx springt die Liste beim Schließen der Bestelldetails immer auf Seite 1. \
            Beispiel: Auf Seite 3, nee, Seite 4 mit dem Filter „Offen“ öffne ich DE-4827. \
            Beim Schließen sollen Seite und Filter erhalten bleiben. Wenn ich aber auf „Bezahlt“ umstelle, soll es wieder bei Seite 1 losgehen. \
            Die URL darf sich dabei nicht ändern. Was bei einem Reload passieren soll, ist noch offen. \
            Bau einen Regressionstest ein und führe pnpm test orders aus. Und noch was, behalte das Tastenkürzel Alt+P bei.";
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let output = crate::cli::run(
            draft.into(),
            model,
            Language::English,
            target,
            Effort::High,
            false,
            rx,
        )
        .await
        .unwrap()
        .text;
        println!("{output}");
        for literal in [
            "src/orders/History.tsx",
            "DE-4827",
            "Offen",
            "Bezahlt",
            "URL",
            "pnpm test orders",
            "Alt+P",
        ] {
            assert!(output.contains(literal), "Missing {literal}");
        }
        let lower = output.to_lowercase();
        assert!(lower.contains("reload") || lower.contains("refresh"));
        assert!(
            lower.contains("page 4")
                || lower.contains("page four")
                || lower.contains("fourth page")
        );
        for unsupported in [
            "page 3",
            "page three",
            "third page",
            "localstorage",
            "sessionstorage",
        ] {
            assert!(!lower.contains(unsupported), "Unexpected {unsupported}");
        }
    }

    #[tokio::test]
    #[ignore = "Uses one request on the local Codex account"]
    async fn live_expand_short_draft() {
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let output = crate::cli::run(
            "Mach die Bestellliste nach Bestellnummer und Kundenname durchsuchbar.".into(),
            Model::Astra,
            Language::German,
            Target::Codex,
            Effort::High,
            false,
            rx,
        )
        .await
        .unwrap()
        .text;
        println!("{output}");
        let lower = output.to_lowercase();
        assert!(lower.contains("bestellnummer") && lower.contains("kundenname"));
        assert!(lower.contains("treffer") || lower.contains("prüf") || lower.contains("test"));
    }

    #[tokio::test]
    #[ignore = "Uses one request on the local Codex account"]
    async fn live_detailed_codex() {
        detailed_orders(Model::Astra, Target::Codex).await;
    }

    #[tokio::test]
    #[ignore = "Uses one request on the local Claude account"]
    async fn live_detailed_claude() {
        detailed_orders(Model::Sonnet, Target::Claude).await;
    }

    async fn research_lighting(model: Model, target: Target) {
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let draft = "Mach die Nachtszene mit den Neonreklamen im Regen filmischer. Das Licht soll weich strahlen, aber die Schrift muss scharf lesbar bleiben. Die Kamera steht still, bitte kein Filmkorn.";
        let result = crate::cli::run(
            draft.into(),
            model,
            Language::English,
            target,
            Effort::High,
            true,
            rx,
        )
        .await
        .unwrap();
        println!("{result:?}");
        assert_eq!(result.research, crate::research::Research::Used);
        assert!(!result.sources.is_empty());
        let text = result.text.to_lowercase();
        assert!(text.contains("bloom") || text.contains("halation"));
        assert!(text.contains("rain") && text.contains("camera") && text.contains("grain"));
        assert!(!text.contains("bp_sources") && !text.contains("https://"));
    }

    #[tokio::test]
    #[ignore = "Uses one Codex request with web search"]
    async fn live_research_codex() {
        research_lighting(Model::Astra, Target::Codex).await;
    }

    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_research_claude() {
        research_lighting(Model::Sonnet, Target::Claude).await;
    }

    #[tokio::test]
    #[ignore = "Uses one Codex request with web search"]
    async fn live_audio_terminology() {
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let draft = "Mach meine Podcaststimme angenehm gleichmäßig laut. Die scharfen S-Laute sollen sanfter sein. Die Atmer dürfen bleiben und es darf nicht künstlich klingen.";
        let result = crate::cli::run(
            draft.into(),
            Model::Astra,
            Language::German,
            Target::Claude,
            Effort::High,
            true,
            rx,
        )
        .await
        .unwrap();
        println!("{result:?}");
        assert_eq!(result.research, crate::research::Research::Used);
        let text = result.text.to_lowercase().replace('-', "");
        assert!(text.contains("deess") || text.contains("dynamisch"));
        assert!(text.contains("atm") || text.contains("atem"));
        assert!(!text.contains("bloom") && !text.contains("neon"));
    }
}
