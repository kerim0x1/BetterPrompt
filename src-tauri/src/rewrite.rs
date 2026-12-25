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
    #[serde(rename = "claude-opus-5-6")]
    Opus,
    #[serde(rename = "claude-sonnet-5-6")]
    Sonnet,
    #[serde(rename = "claude-opus-5-5")]
    Opus55,
    #[serde(rename = "claude-sonnet-5-5")]
    Sonnet55,
}

impl Model {
    pub fn engine(self) -> Engine {
        match self {
            Self::Astra => Engine::Codex(Some("gpt-6.3-astra")),
            Self::Sol => Engine::Codex(Some("gpt-6.2-sol")),
            Self::Default => Engine::Codex(None),
            Self::Fable => Engine::Claude("claude-fable-5-2"),
            Self::Opus => Engine::Claude("claude-opus-5-6"),
            Self::Sonnet => Engine::Claude("claude-sonnet-5-6"),
            Self::Opus55 => Engine::Claude("claude-opus-5-5"),
            Self::Sonnet55 => Engine::Claude("claude-sonnet-5-5"),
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
    // The target only influences the rewrite. The model alone selects the CLI.
    let guidance = match target {
        Target::Codex => include_str!("codex-target.txt"),
        Target::Claude => include_str!("claude-target.txt"),
    };
    // Work out the intent first, then rewrite with the expert words for it.
    let guidance = [
        guidance,
        include_str!("reframe.txt"),
        include_str!("vocabulary.txt"),
    ]
    .map(str::trim)
    .join("\n\n");
    let mut output = include_str!("reframe-output.txt").trim().to_owned();
    if research {
        output.push_str(" If you used web search, add after these notes another separate line containing exactly <<<BP_SOURCES>>> and then up to four relevant HTTPS source URLs from the actual search results, one per line.");
    }
    include_str!("rewrite.txt")
        .trim()
        .replace("{language}", language)
        .replace("{tools}", &tools)
        .replace("{output}", &output)
        .replace("{guidance}", &guidance)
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
            ("claude-opus-5-6", Engine::Claude("claude-opus-5-6")),
            ("claude-sonnet-5-6", Engine::Claude("claude-sonnet-5-6")),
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
        for target in [Target::Codex, Target::Claude] {
            for research in [true, false] {
                let prompt = instructions(Language::Original, Effort::Ultra, target, research);
                assert!(prompt.contains("coyote time") && prompt.contains("linearizability"));
                assert!(prompt.contains("<<<BP_REFRAME>>>") && !prompt.contains('{'));
                assert_eq!(prompt.contains("<<<BP_SOURCES>>>"), research);
                // Windows allows 32,767 characters per command line, including escaped quotes and flags.
                let quoted =
                    prompt.encode_utf16().count() + prompt.matches(['"', '\\', '\n']).count();
                assert!(quoted < 30_000, "{quoted}");
            }
        }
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
        for unsupported in ["page 3", "page three", "third page"] {
            assert!(!lower.contains(unsupported), "Unexpected {unsupported}");
        }
        // Reload is undecided, so browser storage may only appear as something to leave out.
        for sentence in lower.split(['.', '\n']) {
            let stores = sentence.contains("localstorage") || sentence.contains("sessionstorage");
            let ruled_out = ["don't", "don’t", "do not", "avoid", "without", "never"]
                .iter()
                .any(|word| sentence.contains(word));
            assert!(!stores || ruled_out, "Unexpected storage: {sentence}");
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

    // Extra High with web research is the slowest supported path on the 5.6 models.
    async fn reframe(model: Model, draft: &str, expected: &[&str], unrelated: &[&str]) {
        let (_tx, rx) = tokio::sync::oneshot::channel();
        let target = match model.engine() {
            Engine::Codex(_) => Target::Codex,
            Engine::Claude(_) => Target::Claude,
        };
        let started = std::time::Instant::now();
        let result = crate::cli::run(
            draft.into(),
            model,
            Language::English,
            target,
            Effort::XHigh,
            true,
            rx,
        )
        .await
        .unwrap();
        let words = result.text.split_whitespace().count();
        let notes = result.reframe.expect("Notes are missing");
        println!(
            "### {draft}\n{:?}, {words} words\n{}\n\n{notes:#?}\n",
            started.elapsed(),
            result.text
        );
        let text = result.text.to_lowercase();
        assert!(!text.contains("bp_") && !text.contains("goal:"));
        assert!(!notes.goal.is_empty());
        for term in expected {
            // Alternatives are separated by a bar, since good wording varies.
            assert!(
                term.split('|').any(|word| text.contains(word)),
                "Missing {term}"
            );
        }
        for term in unrelated {
            assert!(!text.contains(term), "Unexpected {term}");
        }
    }

    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_reframe_scene() {
        reframe(Model::Opus, "Mach mir in Unreal Engine 5.8 eine verlassene U-Bahn-Station bei Nacht. Ein Zug steht mit offenen Türen da. Keine Menschen.", &["aaa", "lumen", "bloom", "tone curve|tone mapp|tonemapp|color grad|post-process", "roughness", "train"], &["coyote", "netcode"]).await;
    }

    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_reframe_game_feel() {
        reframe(Model::Sonnet, "ey der sprung in meinem jump n run fühlt sich voll scheiße an, irgendwie schwammig und man fällt dauernd von den kanten runter obwohl man gedrückt hat", &["coyote time", "buffer"], &["bloom", "lumen", "color grading", "netcode"]).await;
    }

    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_reframe_performance() {
        reframe(Model::Sonnet, "Mein Unreal Spiel ruckelt jedes mal kurz wenn ein neuer Gegner das erste mal kommt, danach gehts", &["hitch", "shader"], &["bloom", "color grading", "coyote"]).await;
    }

    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_reframe_backend() {
        reframe(Model::Opus, "Wenn Leute im Shop doppelt auf bezahlen klicken wird manchmal zweimal abgebucht. Node und Postgres.", &["idempoten"], &["bloom", "coyote", "player", "aaa"]).await;
    }

    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_reframe_leaves_plain_writing_alone() {
        reframe(
            Model::Sonnet,
            "Schreib meinem Vermieter eine kurze E-Mail, dass die Heizung seit Montag kaputt ist.",
            &["heating"],
            &["bloom", "cinematic", "graphics", "lighting", "player"],
        )
        .await;
    }

    #[tokio::test]
    #[ignore = "Uses one Codex request with web search"]
    async fn live_reframe_codex() {
        reframe(Model::Astra, "wenn ich mit nem freund online spiele springt der andere spieler immer so hin und her und meine treffer zählen nicht obwohl ich voll drauf war", &["interpolat", "lag compensation"], &["bloom", "color grading", "coyote"]).await;
    }

    // A draft that already knows what it wants must come back with every fact intact.
    #[tokio::test]
    #[ignore = "Uses one Claude request with web search"]
    async fn live_reframe_keeps_every_detail() {
        let draft = "Ich baue in Godot 4.4 ein 2D-Metroidvania namens Aschefall, Auflösung 640x360, Pixel Art, bitte nichts Realistisches. \
            In scenes/player/Player.gd ist die Bewegung, in scenes/enemies/Moth.tscn der erste Gegner. \
            Der Dash soll 0,18 Sekunden dauern und genau 96 Pixel weit gehen, danach 0,6 Sekunden Abklingzeit. In der Luft geht nur ein Dash, der lädt sich beim Landen oder an einer Wand wieder auf. \
            Während des Dashs ist man unverwundbar, außer gegen Stacheln, die töten immer. \
            Die Motte hat 3 Lebenspunkte, kreist erst um den Spieler und stürzt dann runter, vorher soll man das deutlich sehen. Wenn man sie im Sturz mit dem Dash trifft, verliert sie 2 Punkte, sonst 1. \
            Taste ist Shift, auf dem Controller R2, und beides muss man umbelegen können. Ob der Dash von Anfang an da ist oder erst gefunden wird, hab ich noch nicht entschieden. \
            Bitte keine Plugins, und Enemy.gd nicht anfassen, die benutzt noch jemand anders. Ach ja und der Sound dash_02.ogg liegt schon in assets/sfx.";
        reframe(
            Model::Opus,
            draft,
            &[
                "godot 4.4",
                "aschefall",
                "640x360|640×360|640 x 360|640 × 360",
                "pixel art|pixel-art",
                "scenes/player/player.gd",
                "scenes/enemies/moth.tscn",
                "0.18",
                "96",
                "0.6",
                "spike",
                "wall",
                "3 hit|three hit|3 health|three health|3 hp",
                "shift",
                "r2",
                "remap|rebind",
                "plugin",
                "enemy.gd",
                "dash_02.ogg",
                "assets/sfx",
                "telegraph|anticipation|wind-up|windup",
                "undecided|not decided|haven't decided|not yet decided|open question|still open",
            ],
            &["photoreal", "lumen", "netcode"],
        )
        .await;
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
