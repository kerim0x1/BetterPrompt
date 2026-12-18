# Contributing

Bug reports, ideas and pull requests are welcome. For anything larger than a small fix, open an issue first so we can agree on the direction.

## Setup

You need Windows, Node.js 22, Rust with the MSVC toolchain, the C++ build tools and WebView2.

```powershell
npm ci
npm run dev
```

## Before you open a pull request

```powershell
npm run check      # TypeScript and Clippy, warnings fail
npm run test:rust  # unit tests, no model requests
npx playwright install chromium
npm test           # UI tests against a mocked desktop bridge
```

CI runs the same commands on every pull request.

## Where things are

| Path | Contents |
| --- | --- |
| `src/` | React interface. `src/affect/` holds the components adapted from Affect UI. |
| `src-tauri/src/` | Rust side: CLI calls, dictation, credentials, hotkey, tray. |
| `src-tauri/src/*.txt` | The instructions sent to the model. |
| `tests/` | Playwright tests for the interface. |
| `packaging/` | Installer build and third-party notices. |

## Good to know

- The model instructions in `src-tauri/src/*.txt` are covered by unit tests in `rewrite.rs`. If you change the wording, update the assertions with it.
- The ignored `live_` tests send real requests through your own Codex or Claude account and use quota. Run them only when you change the instructions or the CLI calls. The commands are listed in the [guide](docs/GUIDE.md#development-on-windows).
- The draft reaches the CLI over stdin only. Do not pass user text as a command-line argument or through a shell.
- Never commit `.local/`. It holds the optional personal dictation key and build output.
- The interface is English. Keep new labels consistent with the existing ones.
- Some drafts in the Rust tests are German on purpose. They cover input in another language and the German "do not search" phrases.
