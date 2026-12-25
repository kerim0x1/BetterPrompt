<div align="center">

<img src="artwork/icon.svg" width="92" height="92" alt="BetterPrompt logo">

# BetterPrompt

**Rough idea in. Expert-grade prompt out.**

A tiny hotkey palette for Windows that turns a messy draft into a detailed, ready-to-paste prompt<br>
for Codex or Claude Code, written by the CLI you are already signed in to.

[![Release](https://img.shields.io/github/v/release/kerim0x1/BetterPrompt?style=flat-square&label=release&labelColor=1b1b1b&color=c1774f)](https://github.com/kerim0x1/BetterPrompt/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/kerim0x1/BetterPrompt/ci.yml?branch=main&style=flat-square&label=CI&labelColor=1b1b1b)](https://github.com/kerim0x1/BetterPrompt/actions/workflows/ci.yml)
![Windows x64](https://img.shields.io/badge/Windows-x64-c1774f?style=flat-square&labelColor=1b1b1b)
![Tauri 2](https://img.shields.io/badge/Tauri-2-c1774f?style=flat-square&logo=tauri&logoColor=ffcfab&labelColor=1b1b1b)
![Rust](https://img.shields.io/badge/Rust-stable-c1774f?style=flat-square&logo=rust&logoColor=ffcfab&labelColor=1b1b1b)
![React 19](https://img.shields.io/badge/React-19-c1774f?style=flat-square&logo=react&logoColor=ffcfab&labelColor=1b1b1b)
[![License: MIT](https://img.shields.io/badge/license-MIT-c1774f?style=flat-square&labelColor=1b1b1b)](LICENSE)

[**Download**](https://github.com/kerim0x1/BetterPrompt/releases/latest) ·
[Features](#features) ·
[Supported](#supported) ·
[Install](#install) ·
[Shortcuts](#shortcuts) ·
[Privacy](#privacy) ·
[Build](#build-from-source) ·
[Guide](docs/GUIDE.md)

<img src="docs/media/demo.webp" width="880" alt="BetterPrompt turning a short draft into a detailed prompt, then showing the web sources and copying the result">

<sub>The result is real model output recorded by the project's live tests, which send this draft in German. The wait is shortened.</sub>

</div>

## Why

You know what you want. Writing it down so that a coding agent gets every detail right is the slow part.

Press <kbd>Ctrl</kbd> + <kbd>O</kbd> in any app, type or dictate the idea the way you would say it, and press <kbd>Enter</kbd>.
BetterPrompt has the model work out every point, name the right techniques and check the result against your draft.
It writes the prompt and nothing else. Running it stays up to you.

> **You type**
>
> *Make the night scene with the neon signs in the rain more cinematic. The light should glow softly, but the lettering has to stay sharp and readable. The camera stays still, no film grain please.*
>
> **You get** (first of eight paragraphs)
>
> Make the existing night scene with neon signs in the rain look noticeably more cinematic. The light should glow softly, the lettering must stay sharp and readable, the camera stays completely still, and there must be no film grain. First look at whatever material you have to work with and establish how the scene is made (3D or game engine, shader or web graphics, compositing, video or image editing, or a generative tool), then carry out the changes with the means that medium actually offers. If the scene itself is not available to you, ask for it. Keep the existing composition, sign wording and overall identity of the scene. The aim is a better-looking version of this shot, not a new one.
>
> <sub>Real model output from the project's live tests. The test sends this draft in German. It is shown here in translation.</sub>

## Features

- **One hotkey.** <kbd>Ctrl</kbd> + <kbd>O</kbd> opens the palette over any app. It lives in the tray and can start with Windows.
- **Your subscription, no API keys.** It runs the Codex CLI or Claude Code you already use.
- **Depth instead of paraphrase.** Every point of the draft is expanded into concrete instructions and compared with the original clause by clause.
- **Your details stay exact.** File paths, commands, numbers and labels are kept literally. A correction like "page 3, no, page 4" means page 4. Open decisions stay open.
- **The right vocabulary.** Describe the effect in your own words. With web research on, the CLI looks up the proper terms and methods, and the sources are listed next to the prompt, never inside it.
- **Two prompt styles.** Optimize for Codex or for Claude Code, independent of which model does the writing.
- **Reframe.** Works out what you really want, finds the expert words for it and explains them next to the prompt. Knows about 500 terms from game development, graphics and concurrency, and aims for AAA quality in games and 3D.
- **Thinking levels.** From Low to Max, plus Ultra on Codex. The choice is remembered per CLI. Opus 5.6 and Sonnet 5.6 have their own setting and start at Extra High.
- **Dictation.** Speak the draft and watch the transcript appear live.
- **Compare and retry.** Switch between Original and Improved, edit the result, or run it again with another model.

<table>
  <tr>
    <td width="50%"><img src="docs/media/models.png" alt="Model menu with Codex CLI and Claude CLI models"><br><b>Pick the writer.</b> Three models per CLI.</td>
    <td width="50%"><img src="docs/media/thinking.png" alt="Thinking slider from Low to Ultra"><br><b>Set the depth.</b> Slider, click or arrow keys.</td>
  </tr>
  <tr>
    <td><img src="docs/media/dictation.png" alt="Dictation with a live level meter"><br><b>Talk instead of typing.</b> Live transcript in the draft.</td>
    <td><img src="docs/media/working.png" alt="Running request with thinking level and elapsed time"><br><b>See what is running.</b> Model, level and elapsed time.</td>
  </tr>
  <tr>
    <td><img src="docs/media/sources.png" alt="Web research popover with three source links"><br><b>Check the sources.</b> Confirmed searches show up to four links.</td>
    <td><img src="docs/media/result-light.png" alt="Improved prompt in the light theme"><br><b>Dark, light or system.</b> Same palette, your theme.</td>
  </tr>
</table>

## Supported

| | |
| --- | --- |
| **Platform** | Windows x64, built and tested on Windows 11. Needs WebView2, which the installer fetches if it is missing. |
| **CLIs** | [Codex CLI](https://developers.openai.com/codex/cli/) and [Claude Code](https://code.claude.com/docs/en/setup). One of them is enough. |
| **Models** | GPT-6.3 Astra, GPT-6.2 Sol and the Codex CLI default. Claude Fable 5.2, Opus 5.6, Sonnet 5.6, Opus 5.5 and Sonnet 5.5. |
| **Thinking** | Low, Medium, High, Extra High, Max. Ultra on Codex only. |
| **Prompt styles** | Codex, Claude Code. Reframe is part of both. |
| **Output language** | English, German, or the language of the draft |
| **Dictation** | [Deepgram](https://console.deepgram.com/) Nova-3 in English, German or auto-detect. Optional, with your own API key. |
| **Interface** | English |
| **Limits** | 32,000 characters per draft, two minutes per request, five from Extra High upwards |

Not supported: macOS, Linux, ARM64 builds and other model providers.

## Install

1. Download `BetterPrompt-Setup-<version>-x64.exe` from the [latest release](https://github.com/kerim0x1/BetterPrompt/releases/latest) and run it. It installs for your Windows account only. The installer is not code-signed, so SmartScreen may ask you to confirm. Each release lists a SHA-256 checksum.
2. Sign in to at least one CLI in a terminal.

   | CLI | Sign in | Check |
   | --- | --- | --- |
   | Codex CLI | `codex login` | `codex login status` |
   | Claude Code | `claude auth login` | `claude auth status` |

3. Press <kbd>Ctrl</kbd> + <kbd>O</kbd>, type a draft and press <kbd>Enter</kbd>.

Requests count against your own Codex or Claude plan. BetterPrompt never changes billing or CLI settings.

## Shortcuts

| Key | Action |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>O</kbd> | Show or hide the palette, from any app |
| <kbd>Enter</kbd> | Improve the draft |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | New line |
| <kbd>Ctrl</kbd> + <kbd>Enter</kbd> | Copy the result and hide |
| <kbd>Ctrl</kbd> + <kbd>M</kbd> | Start dictation, or accept it |
| <kbd>Ctrl</kbd> + <kbd>N</kbd> | Clear and start over |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Settings |
| <kbd>Esc</kbd> | Close a menu, cancel the request, or hide |

While the app runs, <kbd>Ctrl</kbd> + <kbd>O</kbd> replaces "Open file" in other apps. Change or disable the hotkey in the settings.

## Privacy

```mermaid
flowchart LR
    draft([Rough draft]) -- Enter --> app[BetterPrompt]
    app -- "stdin, temp folder, tools off" --> codex["codex exec"]
    app -- "stdin, temp folder, tools off" --> claude["claude --print"]
    codex --> result([Detailed prompt])
    claude --> result
    result -- "Ctrl + Enter" --> clip([Clipboard])
```

- **No history.** Draft and result live in memory and are gone when you quit. Only settings are stored.
- **A locked-down CLI call.** The draft goes to `codex exec --ephemeral` or `claude --print --no-session-persistence` over stdin, in a temporary folder, with shell, file and MCP tools switched off. Your CLI configuration is not touched.
- **Your text does leave the machine.** The chosen CLI sends it to OpenAI or Anthropic, as it does when you use that CLI yourself.
- **Web research is a switch.** It is on by default and one click on the globe turns it off. The model is told to search general terms only. Drafts that contain recognizable keys, e-mail addresses or a "do not search" instruction are sent without search. That check does not catch everything, so turn research off for confidential text.
- **Dictation is opt-in.** Audio is streamed to Deepgram only while you record, and nothing is saved. The API key is encrypted for your Windows account with DPAPI.

## Build from source

You need Node.js 22, Rust with the MSVC toolchain, the C++ build tools and WebView2.

```powershell
npm ci
npm run dev        # run the app
npm run build      # portable BetterPrompt.exe in src-tauri/target/release
npm run setup      # installer in release/
```

```powershell
npm run check      # TypeScript and Clippy
npm run test:rust  # unit tests, no model requests
npx playwright install chromium
npm test           # UI tests against a mocked desktop bridge
```

The [guide](docs/GUIDE.md) covers every feature in detail, the optional live tests and the personal build with a preset dictation key. Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Button, loader, dictation control, thinking slider and color system are adapted from the Affect UI of BetterC0de. Typeface: Inter. Their license texts are in [licenses](licenses/).

BetterPrompt is an independent project and is not affiliated with OpenAI or Anthropic. Product names and logos belong to their owners.

## License

[MIT](LICENSE)
