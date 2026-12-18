import { useRef, useState, type KeyboardEvent, type SubmitEvent } from "react"
import { Globe, Keyboard, KeyRound, Mic, Monitor, Power, SunMoon, Trash2, X } from "lucide-react"
import { Button } from "./affect/button"
import { Choice, IconButton, Keys, Notice } from "./controls"
import {
  desktop, dictationLanguages, message, native, themes,
  type DictationLanguage, type Status, type Theme,
} from "./desktop"
import "./voice-settings.css"

type KeyAction = "change" | "remove" | null

function keyHint(source: Status["deepgram"] | undefined, action: KeyAction) {
  if (!source) return native ? "Loading status …" : "Set up in the Windows app."
  if (source === "missing") return "Only needed for dictation."
  if (action === "remove") return "Remove your own key?"
  if (source === "personal") return action ? "Your own key takes priority." : "Preset for your Windows account."
  return action ? "Replaces the saved key." : "Your own key is saved."
}

function readKey(event: KeyboardEvent): string | null {
  const name = event.key.toUpperCase()
  const main = event.code === "Space" ? "Space"
    : /^Digit[0-9]$/.test(event.code) ? event.code.slice(-1) : name
  if (!(event.metaKey || event.ctrlKey || event.altKey)) return null
  if (!/^[A-Z0-9]$/.test(main) && main !== "Space") return null
  return [
    event.metaKey && "Super", event.ctrlKey && "Ctrl", event.altKey && "Alt",
    event.shiftKey && "Shift", main,
  ].filter(Boolean).join("+")
}

type SettingsProps = {
  status: Status | null
  refresh: () => Promise<void>
  theme: Theme
  onTheme: (theme: Theme) => void
  dictationLanguage: DictationLanguage
  onDictationLanguage: (language: DictationLanguage) => void
  setupVoice: boolean
  researchEnabled: boolean
  toggleResearch: () => void
}

export function Settings({
  status, refresh, theme, onTheme, dictationLanguage, onDictationLanguage, setupVoice, researchEnabled, toggleResearch,
}: SettingsProps) {
  const [recording, setRecording] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [keyAction, setKeyAction] = useState<KeyAction>(null)
  const keyInput = useRef<HTMLInputElement>(null)
  const deepgram = status?.deepgram
  const shortcut = status?.shortcut ?? ""

  async function save(change: () => Promise<void>) {
    setRecording(false)
    setSaving(true)
    setError("")
    try {
      await change()
      await refresh()
    } catch (reason) {
      setError(message(reason))
    } finally {
      setSaving(false)
    }
  }

  function updateKey(key: string) {
    void save(async () => {
      await desktop.setDeepgramKey(key)
      if (keyInput.current) keyInput.current.value = ""
      setKeyAction(null)
    })
  }

  function submitKey(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const key = keyInput.current?.value.trim()
    if (key) return updateKey(key)
    setError(message("voiceKeyInvalid"))
    keyInput.current?.focus()
  }

  function cancelKeyAction() {
    setKeyAction(null)
    setError("")
  }

  function record(event: KeyboardEvent<HTMLButtonElement>) {
    if (!recording || event.key === "Tab") return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === "Escape") {
      setRecording(false)
      setError("")
    } else if (!event.repeat && !["Meta", "Alt", "Control", "Shift"].includes(event.key)) {
      const value = readKey(event)
      if (value) void save(() => desktop.setShortcut(value))
      else setError(message("invalidShortcut"))
    }
  }

  return (
    <section className="settings" aria-label="Settings">
      <div className="settings-list">
        <div className="setting">
          <Keyboard />
          <div className="setting-text">
            <strong>Global shortcut</strong>
            <span>{shortcut === "Ctrl+O" && status?.registered
              ? "Replaces \"Open file\" while the app is running."
              : "Shows or hides the window from any app."}</span>
          </div>
          <div className="key-control">
            <button type="button" className="recorder" data-recording={recording}
              aria-label="Change shortcut" disabled={!status || saving}
              onClick={() => { setError(""); setRecording(!recording) }}
              onKeyDown={record}
              onBlur={() => setRecording(false)}>
              {recording ? "Press keys …" : shortcut ? <Keys combo={shortcut} /> : "Set"}
            </button>
            {shortcut && <IconButton icon={<X />} label="Disable shortcut" disabled={saving}
              onClick={() => void save(() => desktop.setShortcut(""))} />}
          </div>
        </div>
        <div className="setting">
          <Monitor />
          <div className="setting-text">
            <strong>Start with Windows</strong>
            <span>Starts in the background in the system tray.</span>
          </div>
          <button type="button" role="switch" className="switch" aria-label="Start with Windows"
            aria-checked={status?.autostart ?? false} disabled={!status || saving}
            onClick={() => void save(() => desktop.setAutostart(!status?.autostart))}>
            <span />
          </button>
        </div>
        <div className="setting">
          <SunMoon />
          <div className="setting-text"><strong>Appearance</strong></div>
          <Choice label="Appearance" value={theme} options={themes} change={onTheme} />
        </div>
        <div className="setting research-setting">
          <Globe />
          <div className="setting-text">
            <strong>Automatic web research</strong>
            <span>The CLI can look up technical terms online. Turn it off for confidential text.</span>
          </div>
          <button type="button" className="switch" role="switch" aria-label="Automatic web research"
            aria-checked={researchEnabled} onClick={toggleResearch}><span /></button>
        </div>
        <div className="setting voice-language">
          <Mic />
          <div className="setting-text">
            <strong>Dictation language</strong>
            <span>While you dictate, the app sends your audio to Deepgram.</span>
          </div>
          <Choice label="Dictation language" value={dictationLanguage}
            options={dictationLanguages} change={onDictationLanguage} />
        </div>
        <div className="setting voice-key" onKeyDown={event => {
          if (keyAction && event.key === "Escape" && !saving) {
            event.preventDefault()
            cancelKeyAction()
          }
        }}>
          <KeyRound />
          <div className="setting-text">
            <strong id="voice-key-label">Deepgram API key</strong>
            <span role="status" id="voice-key-hint">{keyHint(deepgram, keyAction)}</span>
          </div>
          {deepgram === "missing" || keyAction === "change" ? (
            <form autoComplete="off" onSubmit={submitKey}>
              <input ref={keyInput} type="password" autoComplete="off" spellCheck={false}
                aria-labelledby="voice-key-label" aria-describedby="voice-key-hint"
                placeholder="Paste key" disabled={saving} autoFocus={setupVoice || !!keyAction} />
              <Button type="submit" size="sm" disabled={saving}>Save</Button>
              {keyAction && <IconButton icon={<X />} label="Cancel" disabled={saving}
                onClick={cancelKeyAction} />}
            </form>
          ) : keyAction === "remove" ? (
            <div className="key-control">
              <Button size="sm" variant="destructive" disabled={saving} onClick={() => updateKey("")}>Remove</Button>
              <IconButton icon={<X />} label="Cancel" disabled={saving} onClick={cancelKeyAction} />
            </div>
          ) : deepgram && (
            <div className="key-control">
              <Button size="sm" variant="ghost" disabled={saving} onClick={() => setKeyAction("change")}>
                {deepgram === "personal" ? "Use my own" : "Change"}
              </Button>
              {deepgram === "saved" && <IconButton icon={<Trash2 />} label="Remove Deepgram API key"
                disabled={saving} onClick={() => setKeyAction("remove")} />}
            </div>
          )}
        </div>
      </div>
      {error && <Notice text={error} dismiss={() => setError("")} />}
      {!error && shortcut && !status?.registered && <Notice text={message("shortcutBusy")} />}
      <div className="settings-bottom">
        <p>The app keeps no prompt history. Depending on the model, the selected CLI sends your text to OpenAI or Anthropic.</p>
        <Button size="sm" variant="ghost" icon={<Power />} disabled={!native}
          onClick={() => void desktop.quit()}>Quit app</Button>
      </div>
    </section>
  )
}
