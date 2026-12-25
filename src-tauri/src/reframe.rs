use crate::research::Rewrite;
use serde::Serialize;

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct Reframe {
    pub goal: String,
    pub terms: Vec<Term>,
    pub also: Vec<String>,
    pub missing: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Term {
    pub name: String,
    pub meaning: String,
}

// Move the trailing notes out of the copyable prompt. Unknown lines are dropped, so a
// malformed note can never end up in the clipboard.
pub fn separate(mut rewrite: Rewrite) -> Rewrite {
    let Some((prompt, block)) = rewrite.text.rsplit_once("\n<<<BP_REFRAME>>>") else {
        return rewrite;
    };
    if prompt.trim().is_empty() || !block.starts_with(['\n', '\r']) {
        return rewrite;
    }
    let mut notes = Reframe::default();
    for line in block.lines() {
        let line = line.trim().trim_start_matches(['-', '*', ' ']);
        let Some((label, value)) = line.split_once(':') else {
            continue;
        };
        let value: String = value
            .replace("**", "")
            .trim()
            .chars()
            .filter(|c| !c.is_control())
            .take(400)
            .collect();
        if value.is_empty() {
            continue;
        }
        match label.trim_matches(['*', ' ']) {
            "GOAL" if notes.goal.is_empty() => notes.goal = value,
            "TERM" if notes.terms.len() < 8 => {
                if let Some((name, meaning)) = value.split_once('=') {
                    let (name, meaning) = (name.trim(), meaning.trim());
                    if !name.is_empty() && !meaning.is_empty() {
                        notes.terms.push(Term {
                            name: name.into(),
                            meaning: meaning.into(),
                        });
                    }
                }
            }
            "ALSO" if notes.also.len() < 2 => notes.also.push(value),
            "MISSING" if notes.missing.len() < 2 => notes.missing.push(value),
            _ => {}
        }
    }
    let prompt = prompt.trim_end().to_owned();
    rewrite.text = prompt;
    rewrite.reframe = (notes != Reframe::default()).then_some(notes);
    rewrite
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::research::Research;

    #[test]
    fn notes_and_sources_never_reach_the_copyable_prompt() {
        let reply = "Make the jump forgiving.\n\nGOAL: stays, it is prompt text.\n<<<BP_REFRAME>>>\r\n\
            GOAL: Der Sprung soll sich gut anfühlen.\n- TERM: **coyote time** = Kurz nach der Kante noch springen = fair.\n\
            TERM: no meaning\nTERM: = empty\nALSO: Input lag, if it also happens in menus.\nMISSING: Controller\n\
            MISSING: Tests\nMISSING: Third\nChatter without a label\n\n<<<BP_SOURCES>>>\nhttps://example.org/jump";
        let rewrite = separate(Research::Unconfirmed.finish(reply.into(), true));
        assert_eq!(
            rewrite.text,
            "Make the jump forgiving.\n\nGOAL: stays, it is prompt text."
        );
        assert_eq!(rewrite.sources, ["https://example.org/jump"]);
        let notes = rewrite.reframe.unwrap();
        assert_eq!(notes.goal, "Der Sprung soll sich gut anfühlen.");
        assert_eq!(
            notes.terms,
            [Term {
                name: "coyote time".into(),
                meaning: "Kurz nach der Kante noch springen = fair.".into()
            }]
        );
        assert_eq!(notes.also.len(), 1);
        assert_eq!(notes.missing, ["Controller", "Tests"]);
    }

    #[test]
    fn a_missing_or_malformed_block_keeps_the_prompt() {
        for text in [
            "Only a prompt.",
            "Mention <<<BP_REFRAME>>> inline.",
            "\n<<<BP_REFRAME>>>\nGOAL: x",
        ] {
            let rewrite = separate(Research::Off.finish(text.into(), false));
            assert_eq!((rewrite.text.as_str(), rewrite.reframe), (text, None));
        }
        let rewrite =
            separate(Research::Off.finish("Prompt.\n<<<BP_REFRAME>>>\nnoise".into(), false));
        assert_eq!((rewrite.text.as_str(), rewrite.reframe), ("Prompt.", None));
    }
}
