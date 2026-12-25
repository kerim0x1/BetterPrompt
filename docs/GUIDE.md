# BetterPrompt guide

The full guide to the Windows app. For the short version, see the [README](../README.md).

Press **Ctrl + O** to open the app, type your draft and press **Enter**. By default, **GPT-6.3 Astra** at the **High** thinking level writes an English prompt for **Codex** in plain prose. Running the prompt stays up to you.

BetterPrompt asks the model to work out every part of your draft in detail and to compare the finished prompt with the input point by point. That includes later additions, examples, exceptions and things that must stay unchanged. In a correction such as "page 3, no, page 4", page 4 applies. Open decisions are meant to stay open. The check happens in the same model request. **Original** and **Improved** let you compare both versions yourself.

## Technical terms and web research

Describe the effect you want in your own words. If a neon sign should glow softly and still be easy to read, BetterPrompt can suggest selective bloom and spell out how the glow is produced separately from the sharp letters. The model is asked to pick techniques that fit the medium and to say how the result can be checked.

**Automatic web research** is on by default. While improving, the selected CLI can use its built-in search to look up technical terms and methods. This works with [Codex](https://developers.openai.com/codex/config-basic/) and [Claude Code](https://code.claude.com/docs/en/tools-reference#websearch-tool-behavior). For purely editorial tasks the search may be skipped. A green dot on the globe in the result means the CLI reported a search. A click shows up to four sources named by the model. The links can be copied one by one and are kept separate from the finished prompt. For anything important, check that the listed sources really support it.

**For confidential text**, turn web research off before you send, with the globe in the draft or in the settings. The choice is saved. With search on, search queries can go to external services. The model is told to search for general technical terms only. BetterPrompt also blocks the web search when it recognizes keys, e-mail addresses or certain explicit instructions not to search. That check does not catch every confidential detail. The draft goes to the selected model CLI in both modes. A search can use more of your quota and take longer.

## Install with the setup file

On Windows x64, `BetterPrompt-Setup-<version>-x64.exe` is all you need. It installs BetterPrompt for the current Windows account and adds a Start menu entry. If WebView2 is missing, the bundled Microsoft setup downloads the runtime. A quick-start guide is placed in the install folder as `Getting-Started.txt`.

## Setup

You need WebView2 and the CLI of the model that should write the prompt. Sign in from a terminal, then start `BetterPrompt.exe`.

| CLI for Windows | Models in the menu | Sign in | Check the sign-in |
| --- | --- | --- | --- |
| [Codex CLI](https://developers.openai.com/codex/cli/) | GPT-6.3 Astra, GPT-6.2 Sol, CLI default | `codex login` | `codex login status` |
| [Claude Code](https://code.claude.com/docs/en/setup) | Claude Fable 5.2, Opus 5.6, Sonnet 5.6, Opus 5.5, Sonnet 5.5 | `claude auth login` | `claude auth status` |

The app looks for `codex.exe` and `claude.exe` in the Windows `PATH` and in common install locations, including `%USERPROFILE%\.local\bin` and the global npm packages. If you get an error about unknown options, update that CLI.

The app passes the [full model ID](https://code.claude.com/docs/en/model-config) of the version shown to the Claude CLI through `--model`. The choices are `claude-fable-5-2`, `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-opus-5-5` and `claude-sonnet-5-5`. An update keeps your previous model choice. If Haiku was selected, Sonnet 5.5 is now preselected.

**Claude Max and Ultra include Fable 5.2.** Across all Fable models you can use up to 50 % of your regular weekly limit. With extra usage credit enabled, reaching a usage limit can lead to charges. On Pro, Fable is billed through extra usage credit from the first request. [Anthropic explains the included usage for each plan.](https://support.claude.com/en/articles/15424964-claude-fable-models-on-your-plan)

BetterPrompt does not change any billing settings. When Anthropic bills a request through extra usage credit, the [Claude CLI in `--print` mode](https://code.claude.com/docs/en/model-config#fable-and-usage-credits) does not ask again first.

## Choose a model and a target

**Model** decides which CLI processes your draft. **Optimize for** decides how it words the prompt. You can have Astra write a prompt for Claude Code, for example, or Sonnet write one for Codex. The target alone does not require a second CLI.

- **Codex** puts the desired outcome, the binding requirements and fitting success criteria first. [OpenAI recommendations](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-6.3-astra#prompting-best-practices)
- **Claude** highlights the supplied context, concrete examples and verifiable behavior. For bugs, the observed and the expected behavior are the focus. [Claude Code best practices](https://code.claude.com/docs/en/best-practices)

**Reframe** is part of every rewrite and helps with ideas you cannot name yet. The model first works out what you want, for example a look, a better game feel, smoother performance or a safe checkout. It then picks a handful of fitting expert words from a built-in vocabulary of about 500 terms and writes a shorter prompt around your goal. Games, 3D scenes and visual websites aim for AAA production quality. Engine features such as Lumen are meant to appear only if your draft names the engine.

The sparkle icon in the result shows what was understood, what the terms mean, another possible reading and what you may still want to decide. These notes are never part of the copied text. If the goal is wrong, change the draft and run it again. The idea follows the [reframe skill](https://github.com/cursor/plugins/tree/main/pstack/skills/reframe) from pstack by Lauren Tan.

The output language is set independently to **English**, **German** or **Same as input**. If you change the target while a result is shown, the displayed text stays. **Improve for Claude** or **Improve for Codex** rewrites the original draft.

## Use

The icon in the Windows system tray opens the window, and a right-click offers **Quit**. In the **Settings** you can change or disable the global shortcut. While it is registered, Ctrl + O replaces "Open file" in other apps.

| Key | Action |
| --- | --- |
| Ctrl + O | Show or hide the window |
| Ctrl + M | Start or accept dictation in the draft |
| Enter while dictating | Accept the dictation and keep editing |
| Enter | Improve the prompt |
| Shift + Enter | New line |
| Esc | Close an open menu, cancel the running request or hide the window |
| Ctrl + Enter in the result | Copy and hide |
| Ctrl + N | Clear the texts and start over |
| Ctrl + comma | Open or close the settings |

Click the thinking level next to the model. Drag the slider, click a level or use the arrow keys. Enter takes you back to the text field. **Reset** restores High, or Extra High for Opus 5.6 and Sonnet 5.6. The app remembers the choice for each CLI separately, and Opus 5.6 and Sonnet 5.6 share a setting of their own. A request is stopped after two minutes, or after five from Extra High upwards. **Ultra** exists on Codex only and allows additional agents to review the wording.

While a request runs, you see the active level and the elapsed time. In the result view you can change the level and have the same input processed again with **Improve again**.

## Dictate

Click the microphone in the draft or press **Ctrl + M**. Allow microphone access the first time. Once the bars react to your voice, the recognized words appear directly in the text field. With a text selection, the dictation replaces the selected part. Otherwise it is inserted at the caret.

**✓**, **Enter** or **Ctrl + M** accepts the text. Only another **Enter** sends the draft to the selected CLI. **Esc**, **×** or hiding the window discards the recording and restores the draft. If you type while recording, your edit is kept and the dictation ends.

The **dictation language** in the settings is independent of the output language. You can choose English, German or automatic detection. The distributable version needs your own [Deepgram API key](https://console.deepgram.com/) for this. BetterPrompt stores the key with Windows data protection (DPAPI) for your Windows account. In a personal build, you can replace the built-in default with your own key. Removing it brings the default back.

During dictation, BetterPrompt sends microphone audio to [Deepgram](https://developers.deepgram.com/reference/speech-to-text/listen-streaming) and saves no recording. Depending on your Deepgram account, transcription can cost money. The app also works without dictation and without a Deepgram account.

## Data and configuration

The app stores its settings locally. Draft and result stay in memory while the window is hidden and are discarded when you quit. A running request continues while the window is hidden. **Stop** cancels it.

The app starts `codex exec --ephemeral` or `claude --print --no-session-persistence` in a temporary directory and passes the draft through standard input. Model and thinking level apply to that call only. The app does not change the global configuration of either CLI and never switches providers on its own after an error.

## Development on Windows

You need Node.js, npm, Rust with MSVC, the C++ build tools and WebView2.

```powershell
npm ci
npm run dev
```

`npm run build` produces `src-tauri/target/release/BetterPrompt.exe`. The portable file can be run on its own. Quit a running instance from the tray before you switch versions.

For a private EXE with a preset Deepgram key under your Windows account, run the following commands in PowerShell. The key is entered hidden and only stored as an encrypted file in `.local/`. Do not pass on this EXE or the file `.local/deepgram.dpapi`.

```powershell
.\packaging\Set-PersonalKey.ps1
npm run build:personal
```

`npm run setup` builds the distributable installer in `release/` on Windows. The setup contains the program, the WebView2 bootstrapper, the quick-start guide and the license texts. The installed edition uses its own Windows app profile. The build takes over no sign-in data or personal settings.

```powershell
npm run check
npm run test:rust
npx playwright install chromium
npm test
```

The regular tests run without model requests. The optional live tests send one sample prompt per test through the signed-in account. They use quota and can cost money depending on your billing. Several of them use German drafts on purpose, to cover input in another language.

```powershell
# Astra at High for Claude
cargo test --manifest-path src-tauri/Cargo.toml live_english_rewrite -- --ignored

# Sonnet at High for Codex
cargo test --manifest-path src-tauri/Cargo.toml live_sonnet_for_codex -- --ignored

# Multi-part draft with a correction and an exception, for both CLIs
cargo test --manifest-path src-tauri/Cargo.toml live_detailed_ -- --ignored --nocapture --test-threads=1

# Short idea with detailed German output
cargo test --manifest-path src-tauri/Cargo.toml live_expand_short_draft -- --ignored --nocapture

# Research for a night scene with both CLIs, and for a German audio example
cargo test --manifest-path src-tauri/Cargo.toml live_research_ -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml live_audio_terminology -- --ignored --nocapture
```

## Interface

Button, loader, dictation animation, thinking slider and color system come from the new Affect interface of BetterC0de and were adapted for this app. The license texts are in [licenses](../licenses/). The app does not need BetterC0de to be installed.
