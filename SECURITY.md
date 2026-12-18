# Security

## Reporting a vulnerability

Please report security issues privately through [GitHub security advisories](https://github.com/kerim0x1/BetterPrompt/security/advisories/new), not in a public issue. Include the BetterPrompt version, your Windows version and the steps to reproduce.

Fixes go into the latest release. Older versions do not receive updates.

## What is in scope

- A draft that makes the CLI run a tool, read a file or change a setting on the user's machine.
- User text reaching a command line or a shell instead of stdin.
- The Deepgram key leaving DPAPI protection, or appearing in logs, errors or the installer.
- A web search that happens although research is switched off.

## What is not

- What OpenAI, Anthropic or Deepgram do with the data their services receive.
- Vulnerabilities in the Codex CLI or Claude Code themselves. Please report those to their vendors.
- The installer not being code-signed.
