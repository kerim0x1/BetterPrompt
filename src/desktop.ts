import { invoke, isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"

export const models = {
  "gpt-6.3-astra": "GPT-6.3 Astra",
  "gpt-6.2-sol": "GPT-6.2 Sol",
  default: "CLI-Standard",
  "claude-fable-5-2": "Claude Fable 5.2",
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
}
export const legacyModels: Record<string, Model> = {
  "claude-fable": "claude-fable-5-2",
  "claude-opus": "claude-opus-5-5",
  "claude-sonnet": "claude-sonnet-5-5",
  // Keep the same CLI for previously saved Haiku users. Never select Fable by default.
  "claude-haiku": "claude-sonnet-5-5",
}
export const targets = { codex: "Codex", claude: "Claude" }
export type Target = keyof typeof targets
export const providers = { codex: "Codex CLI", claude: "Claude CLI" }
export type Provider = keyof typeof providers
export function providerFor(model: Model): Provider {
  return model.startsWith("claude-") ? "claude" : "codex"
}

export const claudeEfforts = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra High",
  max: "Max",
}
export const efforts = {
  ...claudeEfforts,
  ultra: "Ultra",
}
export type Effort = keyof typeof efforts
export const defaultEffort = "high"
export const languages = {
  english: "Englisch",
  german: "Deutsch",
  original: "Eingabesprache",
}
export const themes = { dark: "Dunkel", light: "Hell", system: "System" }
export const dictationLanguages = { de: "Deutsch", en: "Englisch", multi: "Automatisch" }
export const researchModes = { on: "An", off: "Aus" }
export type Rewrite = {
  text: string
  research: "off" | "protected" | "unconfirmed" | "used"
  sources: string[]
}
export type DictationLanguage = keyof typeof dictationLanguages
export type DictationEvent = {
  id: string
  kind: "ready" | "interim" | "final" | "done" | "error"
  text: string
}

export type Model = keyof typeof models
export type Language = keyof typeof languages
export type Theme = keyof typeof themes
export type Status = {
  shortcut: string
  registered: boolean
  codexAvailable: boolean
  claudeAvailable: boolean
  autostart: boolean
  deepgram: "missing" | "personal" | "saved"
}

export const native = isTauri()
export const desktop = {
  status: () => invoke<Status>("status"),
  resize: (height: number) => invoke<void>("resize_palette", { height }),
  onOpen: (fn: (settings: boolean) => void) =>
    listen<boolean>("palette-open", ({ payload }) => fn(payload)),
  onHide: (fn: () => void) => listen("palette-hide", fn),
  setDeepgramKey: (key: string) => invoke<void>("set_deepgram_key", { key }),
  onDictation: (fn: (data: DictationEvent) => void) =>
    listen<DictationEvent>("dictation-event", ({ payload }) => fn(payload)),
  beginDictation: (id: string, language: DictationLanguage) =>
    invoke<void>("dictation_begin", { id, language }),
  dictationAudio: (id: string, audio: ArrayBuffer) =>
    invoke<void>("dictation_audio", new Uint8Array(audio), { headers: { "x-dictation-id": id } }),
  finishDictation: (id: string) => invoke<void>("dictation_finish", { id }),
  cancelDictation: (id: string) => invoke<void>("dictation_cancel", { id }),
  hide: () => invoke<void>("hide_palette"),
  quit: () => invoke<void>("quit"),
  setShortcut: (shortcut: string) => invoke<void>("set_shortcut", { shortcut }),
  setAutostart: (enabled: boolean) => invoke<void>("set_autostart", { enabled }),
  enhance: (prompt: string, model: Model, language: Language, effort: Effort, target: Target, research: boolean) =>
    invoke<Rewrite>("enhance", { prompt, model, language, effort, target, research }),
  cancel: () => invoke<void>("cancel"),
}

const errors: Record<string, string> = {
  voiceBrowser: "Öffne die Windows-App, um zu diktieren.",
  voicePermission: "Mikrofonzugriff verweigert. Erlaube BetterPrompt den Zugriff und prüfe die Windows-Datenschutzeinstellungen.",
  voiceAudio: "Das Mikrofon ist nicht verfügbar. Prüfe dein Eingabegerät und versuche es erneut.",
  voiceEmpty: "Keine Sprache erkannt. Versuche es noch einmal.",
  voiceKeyMissing: "Hinterlege einen Deepgram-API-Schlüssel in den Einstellungen.",
  voiceKeyInvalid: "Prüfe den Deepgram-API-Schlüssel und seine Berechtigungen in den Einstellungen.",
  voiceBusy: "Ein Diktat läuft bereits. Warte einen Moment und versuche es erneut.",
  voiceLimit: "Das Deepgram-Limit ist erreicht. Versuche es später erneut.",
  voiceCredit: "Prüfe das Guthaben deines Deepgram-Projekts.",
  voiceNetwork: "Die Verbindung zu Deepgram wurde unterbrochen. Versuche es erneut.",
  voiceLanguage: "Prüfe die Diktiersprache in den Einstellungen.",
  voiceTimeout: "Deepgram hat nicht rechtzeitig geantwortet. Versuche es erneut.",
  model: "Dieses Modell ist für dein Konto nicht verfügbar. Wähle ein anderes Modell.",
  effort: "Das Modell unterstützt diese Thinking-Stufe nicht. Wähle eine andere Stufe.",
  emptyInput: "Gib einen Prompt ein.",
  incomplete: "Das Modell hat sein Textlimit erreicht. Dein Entwurf ist erhalten. Versuche es mit einem anderen Modell.",
  interrupted: "Die Ausgabe wurde unterbrochen. Dein Entwurf ist erhalten. Versuche es erneut.",
  tooLong: "Kürze deinen Prompt auf höchstens 32.000 Zeichen.",
  busy: "Es wird noch eine Anfrage bearbeitet.",
  clipboard: "Kopieren fehlgeschlagen. Markiere den Text und drücke Strg + C.",
  shortcutBusy: "Das Kürzel ist bereits belegt. Wähle eine andere Tastenkombination.",
  invalidShortcut: "Drücke Strg, Alt oder Win zusammen mit einem Buchstaben, einer Ziffer oder der Leertaste.",
  settings: "Die Einstellungen konnten nicht gespeichert werden.",
  autostart: "Der Windows-Autostart konnte nicht geändert werden.",
  window: "Das Fenster konnte nicht angepasst werden.",
  browser: "Öffne die Windows-App, um deine lokale CLI zu verwenden.",
}

export function message(error: unknown, provider: Provider = "codex") {
  if (typeof error === "string" && Object.hasOwn(errors, error)) return errors[error]
  const cli = providers[provider]
  const claude = provider === "claude"
  const login = claude ? "claude auth login" : "codex login"
  switch (error) {
    case "missing": return claude
      ? "Claude CLI fehlt. Installiere Claude Code für Windows und melde dich mit claude auth login an."
      : "Codex CLI fehlt. Installiere sie mit npm install -g @openai/codex und melde dich mit codex login an."
    case "auth": return "Melde dich im Terminal mit " + login + " an und versuche es erneut."
    case "network": return cli + " ist gerade nicht erreichbar. Prüfe deine Internetverbindung."
    case "version": return "Aktualisiere die " + cli + " und versuche es erneut."
    case "limit": return "Das Nutzungslimit der " + cli + " ist erreicht. Versuche es später erneut."
    case "timeout": return "Die " + cli + " hat nach zwei Minuten noch nicht geantwortet."
    case "empty": return "Die " + cli + " hat keinen Text zurückgegeben. Versuche es erneut."
    default: return "Die " + cli + " konnte den Prompt nicht verbessern. Prüfe die Anmeldung mit "
      + (claude ? "claude auth status" : "codex login status") + " im Terminal."
  }
}
