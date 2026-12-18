# BetterPrompt

[English](../README.md) · **Deutsch**

Ausführliche Anleitung zur Windows-App. Die Kurzfassung auf Englisch steht in der [README](../README.md).

Mit **Strg + O** öffnest du die Windows-App. Gib deinen Entwurf ein und drücke **Enter**. Standardmäßig erstellt **GPT-6.3 Astra** auf der Thinking-Stufe **High** einen englischen Prompt für **Codex** als Fließtext. Die Ausführung bleibt dir überlassen.

BetterPrompt fordert das Modell auf, jeden Teil deines Entwurfs detailliert auszuarbeiten und den fertigen Prompt Punkt für Punkt mit der Eingabe abzugleichen. Das gilt auch für nachträgliche Ergänzungen, Beispiele, Ausnahmen und Dinge, die unverändert bleiben sollen. Bei einer Korrektur wie „Seite 3, nein, Seite 4“ gilt Seite 4. Offene Entscheidungen sollen offen bleiben. Die Prüfung erfolgt in derselben Modellanfrage. Über **Original** und **Verbessert** kannst du beide Fassungen selbst vergleichen.

## Fachbegriffe und Webrecherche

Beschreibe den gewünschten Effekt in deinen eigenen Worten. Wenn etwa eine Neonreklame weich leuchten und trotzdem gut lesbar bleiben soll, kann BetterPrompt selektives Bloom vorschlagen und ausarbeiten, wie das Leuchten getrennt von den scharfen Buchstaben entsteht. Das Modell soll Techniken passend zum Medium auswählen und erklären, woran sich das Ergebnis überprüfen lässt.

Die **automatische Webrecherche** ist standardmäßig aktiv. Beim Verbessern kann die gewählte CLI mit ihrer eingebauten Suche gezielt Fachbegriffe und Verfahren nachschlagen. Das funktioniert mit [Codex](https://developers.openai.com/codex/config-basic/) und [Claude Code](https://code.claude.com/docs/en/tools-reference#websearch-tool-behavior). Bei rein redaktionellen Aufgaben kann die Suche entfallen. Der grüne Punkt am Globus im Ergebnis zeigt an, dass die CLI eine Suche gemeldet hat. Ein Klick zeigt bis zu vier vom Modell angegebene Quellen. Die Links lassen sich einzeln kopieren und sind vom fertigen Prompt getrennt. Prüfe bei wichtigen Angaben, ob die genannten Quellen sie tatsächlich stützen.

**Bei vertraulichen Texten** schalte die Webrecherche vor dem Absenden am Globus im Entwurf oder in den Einstellungen aus. Die Auswahl bleibt gespeichert. Mit aktivierter Suche können Suchanfragen an externe Dienste gehen. Das Modell soll ausschließlich allgemeine Fachbegriffe suchen. BetterPrompt sperrt die Websuche zusätzlich bei erkennbaren Schlüsseln, E-Mail-Adressen und einigen ausdrücklichen Suchverboten. Die Erkennung erfasst nicht alle vertraulichen Inhalte. Der Entwurf geht in beiden Modi an die gewählte Modell-CLI. Eine Suche kann den Verbrauch deines Kontingents und die Bearbeitungszeit erhöhen.

## Installation mit der Setup-Datei

Für Windows x64 genügt die Datei `BetterPrompt-Setup-1.2.0-x64.exe`. Sie installiert BetterPrompt für das aktuelle Windows-Konto und richtet einen Eintrag im Startmenü ein. Falls WebView2 fehlt, lädt das mitgelieferte Microsoft-Setup die Laufzeit aus dem Internet. Eine Kurzanleitung liegt als `Erste-Schritte.txt` im Installationsordner.

## Einrichten

Du brauchst WebView2 und die CLI des Modells, das den Prompt schreiben soll. Melde dich im Terminal an und starte dann `BetterPrompt.exe`.

| CLI für Windows | Modelle im Menü | Anmelden | Anmeldung prüfen |
| --- | --- | --- | --- |
| [Codex CLI](https://developers.openai.com/codex/cli/) | GPT-6.3 Astra, GPT-6.2 Sol, CLI-Standard | `codex login` | `codex login status` |
| [Claude Code](https://code.claude.com/docs/en/setup) | Claude Fable 5.2, Opus 5.5, Sonnet 5.5 | `claude auth login` | `claude auth status` |

Die App sucht `codex.exe` und `claude.exe` im Windows-`PATH` und an üblichen Installationsorten, darunter `%USERPROFILE%\.local\bin` und die globalen npm-Pakete. Bei einer Fehlermeldung zu unbekannten Optionen aktualisiere die betreffende CLI.

Die App übergibt der Claude CLI über `--model` die [vollständige Modell-ID](https://code.claude.com/docs/en/model-config) der angezeigten Version. Zur Auswahl stehen `claude-fable-5-2`, `claude-opus-5-5` und `claude-sonnet-5-5`. Beim Update bleibt die bisherige Modellauswahl erhalten. Falls Haiku gewählt war, ist jetzt Sonnet 5.5 vorausgewählt.

**Bei Claude Max und Ultra ist Fable 5.2 enthalten.** Für alle Fable-Modelle zusammen kannst du bis zu 50 % deines regulären Wochenlimits nutzen. Bei aktiviertem Zusatzguthaben können nach Erreichen eines Nutzungslimits Kosten entstehen. Bei Pro wird Fable regulär ab der ersten Anfrage über Zusatzguthaben abgerechnet. [Anthropic erläutert die enthaltene Nutzung für jedes Abo.](https://support.claude.com/en/articles/15424964-claude-fable-models-on-your-plan)

BetterPrompt ändert keine Abrechnungseinstellungen. Wenn Anthropic eine Anfrage über Zusatzguthaben abrechnet, fragt die [Claude CLI im Modus `--print`](https://code.claude.com/docs/en/model-config#fable-and-usage-credits) vorher nicht noch einmal nach.

## Modell und Ziel wählen

**Modell** bestimmt, welche CLI deinen Entwurf verarbeitet. **Optimieren für** bestimmt, wie sie den Prompt formuliert. Du kannst beispielsweise mit Astra einen Prompt für Claude Code schreiben lassen oder mit Sonnet einen Prompt für Codex. Für das Ziel allein brauchst du keine zweite CLI.

- **Codex** stellt das gewünschte Ergebnis, die verbindlichen Vorgaben und passende Erfolgskriterien in den Vordergrund. [OpenAI-Empfehlungen](https://developers.openai.com/api/docs/guides/latest-model?model=gpt-6.3-astra#prompting-best-practices)
- **Claude** hebt den mitgelieferten Kontext, konkrete Beispiele und prüfbares Verhalten hervor. Bei Fehlern stehen das beobachtete und das erwartete Verhalten im Mittelpunkt. [Claude Code Best Practices](https://code.claude.com/docs/en/best-practices)

Die Ausgabesprache lässt sich unabhängig auf **Englisch**, **Deutsch** oder **Eingabesprache** stellen. Wechselst du beim Ergebnis das Ziel, bleibt der angezeigte Text erhalten. Mit **Für Claude verbessern** oder **Für Codex verbessern** lässt du den ursprünglichen Entwurf neu formulieren.

## Verwenden

Das Symbol im Windows-Infobereich öffnet das Fenster und bietet per Rechtsklick **Beenden** an. Unter **Einstellungen** kannst du das globale Kürzel ändern oder deaktivieren. Solange es registriert ist, ersetzt Strg + O in anderen Apps „Datei öffnen“.

| Taste | Funktion |
| --- | --- |
| Strg + O | Fenster einblenden oder ausblenden |
| Strg + M | Im Entwurf das Diktat starten oder übernehmen |
| Enter beim Diktieren | Diktat übernehmen und weiter bearbeiten |
| Enter | Prompt verbessern |
| Shift + Enter | Neue Zeile |
| Esc | Offenes Menü schließen, laufende Anfrage abbrechen oder Fenster ausblenden |
| Strg + Enter im Ergebnis | Kopieren und ausblenden |
| Strg + N | Texte leeren und neu beginnen |
| Strg + Komma | Einstellungen öffnen oder schließen |

Klicke neben dem Modell auf die Thinking-Stufe. Ziehe den Regler, klicke auf eine Stufe oder nutze die Pfeiltasten. Enter bringt dich zurück zum Textfeld. **Reset** stellt High wieder her. Die App merkt sich die Auswahl für jede CLI separat. **Ultra** gibt es nur bei Codex und erlaubt zusätzliche Agenten zur Prüfung der Formulierung.

Während der Verarbeitung siehst du die aktive Stufe und die verstrichene Zeit. In der Ergebnisansicht kannst du die Stufe wechseln und mit **Erneut verbessern** dieselbe Eingabe noch einmal bearbeiten lassen.

## Diktieren

Klicke im Entwurf auf das Mikrofon oder drücke **Strg + M**. Erlaube beim ersten Mal den Mikrofonzugriff. Wenn die Balken auf deine Stimme reagieren, siehst du die erkannten Wörter direkt im Textfeld. Bei einer Textauswahl ersetzt das Diktat den markierten Abschnitt. Ansonsten wird es an der Schreibmarke eingefügt.

Mit **✓**, **Enter** oder **Strg + M** übernimmst du den Text. Erst ein weiteres **Enter** schickt den Entwurf zur Verbesserung an die gewählte CLI. **Esc**, **×** oder Ausblenden verwirft die Aufnahme und stellt den Entwurf wieder her. Tippst du während der Aufnahme, bleibt deine Bearbeitung erhalten und das Diktat endet.

Die **Diktiersprache** in den Einstellungen ist unabhängig von der Ausgabesprache. Zur Auswahl stehen Deutsch, Englisch und automatische Spracherkennung. Die weitergebbare Version benötigt dafür einen eigenen [Deepgram-API-Schlüssel](https://console.deepgram.com/). Den Schlüssel speichert BetterPrompt mit Windows-Datenschutz (DPAPI) für dein Windows-Konto. Die eingebaute Vorgabe einer persönlichen Version kannst du durch einen eigenen Schlüssel ersetzen. Beim Entfernen greift die Vorgabe wieder.

BetterPrompt überträgt während des Diktats Mikrofon-Audio an [Deepgram](https://developers.deepgram.com/reference/speech-to-text/listen-streaming) und speichert keine Aufnahme. Je nach Deepgram-Konto kann die Transkription Kosten verursachen. Du kannst die App auch ohne Diktat und ohne Deepgram-Konto verwenden.

## Daten und Konfiguration

Die App speichert Einstellungen lokal. Entwurf und Ergebnis bleiben beim Ausblenden im Arbeitsspeicher und werden beim Beenden verworfen. Die aktive Anfrage läuft beim Ausblenden weiter. Mit **Stopp** kannst du sie abbrechen.

Die App startet `codex exec --ephemeral` oder `claude --print --no-session-persistence` in einem temporären Verzeichnis. Sie übergibt den Entwurf über die Standardeingabe. Modell und Thinking-Stufe gelten für den jeweiligen Aufruf. Die App ändert die globale Konfiguration beider CLIs nicht und wechselt bei Fehlern nicht automatisch den Anbieter.

## Entwicklung unter Windows

Vorausgesetzt sind Node.js, npm, Rust mit MSVC, die C++-Buildtools und WebView2.

```powershell
npm ci
npm run dev
```

`npm run build` erzeugt `src-tauri/target/release/BetterPrompt.exe`. Die portable Datei kann separat ausgeführt werden. Eine laufende Instanz vor dem Wechsel der Version über das Tray beenden.

Für eine private EXE mit voreingestelltem Deepgram-Schlüssel unter deinem Windows-Konto kannst du die folgenden Befehle in PowerShell ausführen. Die Eingabe wird verdeckt abgefragt und nur als verschlüsselte Datei in `.local/` abgelegt. Gib diese EXE und die Datei `.local/deepgram.dpapi` nicht weiter.

```powershell
.\packaging\Set-PersonalKey.ps1
npm run build:personal
```

Mit `npm run setup` erstellst du unter Windows die weitergebbare Installationsdatei in `release/`. Das Setup enthält das Programm, die WebView2-Starthilfe, die Kurzanleitung und Lizenztexte. Die installierte Ausgabe verwendet ein eigenes Windows-App-Profil. Der Build übernimmt keine Anmeldedaten oder persönlichen Einstellungen.

```powershell
npm run check
npm run test:rust
npx playwright install chromium
npm test
```

Die regulären Tests laufen ohne Modellanfragen. Die optionalen Live-Tests senden pro Test einen Beispielprompt über das angemeldete Konto. Sie verbrauchen Kontingent und können je nach Abrechnung Kosten verursachen.

```powershell
# Astra mit High für Claude
cargo test --manifest-path src-tauri/Cargo.toml live_english_rewrite -- --ignored

# Sonnet mit High für Codex
cargo test --manifest-path src-tauri/Cargo.toml live_sonnet_for_codex -- --ignored

# Mehrteiliger Entwurf mit Korrektur und Ausnahme für beide CLIs
cargo test --manifest-path src-tauri/Cargo.toml live_detailed_ -- --ignored --nocapture --test-threads=1

# Kurze Idee mit detaillierter deutscher Ausgabe
cargo test --manifest-path src-tauri/Cargo.toml live_expand_short_draft -- --ignored --nocapture

# Recherche für eine Nachtszene mit beiden CLIs und für ein deutsches Audiobeispiel
cargo test --manifest-path src-tauri/Cargo.toml live_research_ -- --ignored --nocapture
cargo test --manifest-path src-tauri/Cargo.toml live_audio_terminology -- --ignored --nocapture
```

## Oberfläche

Button, Ladeanzeige, Diktieranimation, Thinking-Regler und Farbsystem stammen aus der neuen Affect-Oberfläche von BetterC0de und wurden für diese App angepasst. Die Lizenztexte liegen in [licenses](../licenses/). Die App benötigt keine BetterC0de-Installation.
