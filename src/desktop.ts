import { invoke, isTauri } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"

export const models = {
  "gpt-6.3-astra": "GPT-6.3 Astra",
  "gpt-6.2-sol": "GPT-6.2 Sol",
  default: "CLI default",
  "claude-fable-5-2": "Claude Fable 5.2",
  "claude-opus-5-6": "Claude Opus 5.6",
  "claude-sonnet-5-6": "Claude Sonnet 5.6",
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
// The 5.6 levels are calibrated differently, so they keep their own setting and start at Extra High.
export type EffortProfile = Provider | "claude56"
export function effortProfileFor(model: Model): EffortProfile {
  return model === "claude-opus-5-6" || model === "claude-sonnet-5-6" ? "claude56" : providerFor(model)
}
export const defaultEfforts = {
  codex: defaultEffort, claude: defaultEffort, claude56: "xhigh",
} as const satisfies Record<EffortProfile, Effort>
export const languages = {
  english: "English",
  german: "German",
  original: "Same as input",
}
export const themes = { dark: "Dark", light: "Light", system: "System" }
export const dictationLanguages = { de: "German", en: "English", multi: "Auto-detect" }
export const switchModes = { on: "On", off: "Off" }
export type Reframe = {
  goal: string
  terms: { name: string; meaning: string }[]
  also: string[]
  missing: string[]
}
export type Rewrite = {
  text: string
  research: "off" | "protected" | "unconfirmed" | "used"
  sources: string[]
  reframe?: Reframe | null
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
  voiceBrowser: "Open the Windows app to dictate.",
  voicePermission: "Microphone access was denied. Allow BetterPrompt to use it and check the Windows privacy settings.",
  voiceAudio: "The microphone is not available. Check your input device and try again.",
  voiceEmpty: "No speech detected. Try again.",
  voiceKeyMissing: "Add a Deepgram API key in the settings.",
  voiceKeyInvalid: "Check the Deepgram API key and its permissions in the settings.",
  voiceBusy: "A dictation is already running. Wait a moment and try again.",
  voiceLimit: "The Deepgram limit has been reached. Try again later.",
  voiceCredit: "Check the balance of your Deepgram project.",
  voiceNetwork: "The connection to Deepgram was interrupted. Try again.",
  voiceLanguage: "Check the dictation language in the settings.",
  voiceTimeout: "Deepgram did not respond in time. Try again.",
  model: "This model is not available for your account. Choose another model.",
  effort: "The model does not support this thinking level. Choose another level.",
  emptyInput: "Enter a prompt.",
  incomplete: "The model reached its text limit. Your draft is kept. Try another model.",
  interrupted: "The output was interrupted. Your draft is kept. Try again.",
  tooLong: "Shorten your prompt to 32,000 characters or fewer.",
  busy: "A request is still running.",
  clipboard: "Copying failed. Select the text and press Ctrl + C.",
  shortcutBusy: "This shortcut is already in use. Choose another key combination.",
  invalidShortcut: "Press Ctrl, Alt or Win together with a letter, a digit or the space bar.",
  settings: "The settings could not be saved.",
  autostart: "The Windows autostart setting could not be changed.",
  window: "The window could not be resized.",
  browser: "Open the Windows app to use your local CLI.",
}

export function message(error: unknown, provider: Provider = "codex") {
  if (typeof error === "string" && Object.hasOwn(errors, error)) return errors[error]
  const cli = providers[provider]
  const claude = provider === "claude"
  const login = claude ? "claude auth login" : "codex login"
  switch (error) {
    case "missing": return claude
      ? "Claude CLI is missing. Install Claude Code for Windows and sign in with claude auth login."
      : "Codex CLI is missing. Install it with npm install -g @openai/codex and sign in with codex login."
    case "auth": return "Sign in with " + login + " in a terminal and try again."
    case "network": return cli + " cannot be reached right now. Check your internet connection."
    case "version": return "Update " + cli + " and try again."
    case "limit": return "The usage limit of " + cli + " has been reached. Try again later."
    case "timeout": return cli + " has not answered in time. Try again or choose a lower thinking level."
    case "empty": return cli + " returned no text. Try again."
    default: return cli + " could not improve the prompt. Check the sign-in with "
      + (claude ? "claude auth status" : "codex login status") + " in a terminal."
  }
}
