import {
  useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent,
} from "react"
import {
  ArrowLeft, Check, Copy, CornerDownLeft, Globe, GlobeOff, Languages, RotateCcw, Settings as Gear,
  Square, SquarePen, X,
} from "lucide-react"
import { Button } from "./affect/button"
import { VoiceControl } from "./affect/VoiceControl"
import { useDictation } from "./useDictation"
import logo from "../artwork/icon.svg"
import { Choice, IconButton, Keys, Notice, Tip, usePreference } from "./controls"
import {
  claudeEfforts, defaultEfforts, desktop, dictationLanguages, effortProfileFor, efforts, languages, legacyModels, message, models, native,
  providerFor, providers, switchModes, targets, themes, type Status, type Target, type Rewrite,
} from "./desktop"
import { ModelPicker, TargetPicker } from "./Models"
import { Settings } from "./Settings"
import { ReframeInfo } from "./ReframeInfo"
import { ResearchInfo } from "./ResearchInfo"
import { ThinkingPicker, ThinkingStatus, type ActiveRequest } from "./Thinking"

const MAX_LENGTH = 32_000

export function App() {
  const panel = useRef<HTMLElement>(null)
  const editor = useRef<HTMLTextAreaElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const [settings, setSettings] = useState(false)
  const [setupVoice, setSetupVoice] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [theme, setTheme] = usePreference("theme", themes, "dark")
  const [language, setLanguage] = usePreference("language", languages, "english")
  const [researchMode, setResearchMode] = usePreference("webResearch", switchModes, "on")
  const researchEnabled = researchMode === "on"
  const toggleResearch = () => setResearchMode(researchEnabled ? "off" : "on")
  const [dictationLanguage, setDictationLanguage] = usePreference("dictationLanguage", dictationLanguages, "en")
  const [model, setModel] = usePreference("model", models, "gpt-6.3-astra", legacyModels)
  const [target, setTarget] = usePreference("target", targets, "codex")
  const [codexEffort, setCodexEffort] = usePreference("effort", efforts, defaultEfforts.codex)
  const [claudeEffort, setClaudeEffort] = usePreference("claudeEffort", claudeEfforts, defaultEfforts.claude)
  const [claude56Effort, setClaude56Effort] = usePreference("claude56Effort", claudeEfforts, defaultEfforts.claude56)
  const provider = providerFor(model)
  const available = provider === "claude" ? status?.claudeAvailable : status?.codexAvailable
  const effortProfile = effortProfileFor(model)
  const effort = { codex: codexEffort, claude: claudeEffort, claude56: claude56Effort }[effortProfile]
  const [draft, setDraft] = useState("")
  const [rewrite, setRewrite] = useState<Rewrite | null>(null)
  const result = rewrite?.text ?? null
  const [generatedFor, setGeneratedFor] = useState<Target | null>(null)
  const [showResult, setShowResult] = useState(false)
  const [request, setRequest] = useState<ActiveRequest | null>(null)
  const working = request !== null
  const [error, setError] = useState("")
  const voice = useDictation(editor, setDraft, setError)
  const cancelVoice = voice.cancel
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<number | undefined>(undefined)
  const tooLong = draft.length > MAX_LENGTH
  const canSend = draft.trim().length > 0 && !tooLong && !working && !voice.active
  const shortcutBusy = status?.shortcut && !status.registered

  const refresh = useCallback(async () => {
    if (!native) return
    try {
      setStatus(await desktop.status())
    } catch {
      setError(message("settings"))
    }
  }, [])

  useLayoutEffect(() => {
    const darkMode = matchMedia("(prefers-color-scheme: dark)")
    const apply = () => {
      document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && darkMode.matches))
    }
    apply()
    darkMode.addEventListener("change", apply)
    return () => darkMode.removeEventListener("change", apply)
  }, [theme])

  useLayoutEffect(() => {
    if (!native) {
      document.documentElement.classList.add("browser")
      return
    }
    const root = panel.current!
    const onOpen = desktop.onOpen(openSettings => {
      if (openSettings) cancelVoice()
      setSetupVoice(false)
      setSettings(openSettings)
      void refresh()
      requestAnimationFrame(() => (openSettings ? back : editor).current?.focus())
    })
    void refresh()
    // The local WebView hugs the editor, including its transparent shadow.
    const size = new ResizeObserver(() => {
      void desktop.resize(Math.ceil(root.getBoundingClientRect().height))
        .catch(() => setError(message("window")))
    })
    size.observe(root)
    return () => {
      size.disconnect()
      void onOpen.then(unlisten => unlisten())
      window.clearTimeout(copyTimer.current)
    }
  }, [refresh, cancelVoice])

  useLayoutEffect(() => {
    if (settings && setupVoice) return
    const el = settings ? back.current : editor.current
    el?.focus({ preventScroll: true })
    if (!settings && showResult && editor.current) {
      editor.current.setSelectionRange(0, 0)
      editor.current.scrollTop = 0
    }
  }, [settings, setupVoice, showResult, working])

  function openSettings(voiceSetup = false) {
    cancelVoice()
    setSetupVoice(voiceSetup)
    setSettings(true)
    void refresh()
  }

  function toggleVoice() {
    if (working || settings || showResult) return
    if (voice.active) return voice.accept()
    if (status?.deepgram === "missing") return openSettings(true)
    void voice.start(dictationLanguage)
  }

  function hide() {
    cancelVoice()
    if (native) void desktop.hide()
  }

  function reset() {
    if (working || voice.active) return
    setRewrite(null)
    setGeneratedFor(null)
    setShowResult(false)
    setDraft("")
    setError("")
    setCopied(false)
    editor.current?.focus()
  }

  async function submit() {
    if (!canSend) return
    if (!native) return setError(message("browser"))
    setError("")
    setRequest({ model, effort, started: performance.now() })
    setCopied(false)
    try {
      const completed = await desktop.enhance(draft.trim(), model, language, effort, target, researchEnabled)
      setRewrite(completed)
      setGeneratedFor(target)
      setShowResult(true)
      if (!available) void refresh()
    } catch (reason) {
      if (reason !== "cancelled") setError(message(reason, provider))
      if (reason === "missing") void refresh()
    } finally {
      setRequest(null)
    }
  }

  async function copy(close: boolean) {
    if (!result?.trim()) return
    try {
      await navigator.clipboard.writeText(result)
      setCopied(true)
      setError("")
      clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800)
      if (close) hide()
    } catch {
      setError(message("clipboard"))
      editor.current?.focus()
      editor.current?.select()
    }
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return
    // A closing popup can still be mounted when focus has returned to the editor.
    if (event.target instanceof Element && event.target.closest('[role="menu"], [data-thinking-popover], [data-research-popover], [data-reframe-popover]')) return
    if (event.key === "Escape") {
      event.preventDefault()
      if (voice.active) cancelVoice()
      else if (settings) setSettings(false)
      else if (working) void desktop.cancel()
      else hide()
    } else if (event.ctrlKey && event.key === ",") {
      event.preventDefault()
      if (settings) setSettings(false)
      else openSettings()
    } else if (!settings && event.ctrlKey && !event.altKey && event.key.toLowerCase() === "m") {
      event.preventDefault()
      if (!event.repeat) toggleVoice()
    } else if (!settings && event.ctrlKey && event.key.toLowerCase() === "n") {
      event.preventDefault()
      reset()
    } else if (event.target === editor.current && !event.altKey && !event.shiftKey) {
      if (event.key === "Enter" && (!showResult || event.ctrlKey)) {
        event.preventDefault()
        if (!event.repeat && !working) {
          if (voice.active) voice.accept()
          else if (showResult) void copy(true)
          else void submit()
        }
      } else if (event.ctrlKey && event.key.toLowerCase() === "c" && showResult && !working
        && editor.current?.selectionStart === editor.current?.selectionEnd) {
        event.preventDefault()
        void copy(false)
      }
    }
  }

  // Escape still works when a toolbar menu has just closed or focus is on body.
  useEffect(() => {
    function fallback(event: globalThis.KeyboardEvent) {
      if (event.target === document.body && !event.defaultPrevented && event.key === "Escape") {
        if (voice.active) cancelVoice()
        else if (settings) setSettings(false)
        else if (working) void desktop.cancel()
        else hide()
      }
    }
    window.addEventListener("keydown", fallback)
    return () => window.removeEventListener("keydown", fallback)
  }, [settings, working, voice.active, cancelVoice])

  const warning = error || (tooLong ? message("tooLong") : available === false ? message("missing", provider) : "")
  const current = showResult ? (result ?? "") : (voice.preview ?? draft)
  const focusEditor = () => editor.current?.focus({ preventScroll: true })
  const generationControls = <>
    <ModelPicker value={model} change={key => { setModel(key); setError("") }} focusEditor={focusEditor} />
    <ThinkingPicker key={effortProfile} model={model} value={effort}
      onChange={next => {
        if (effortProfile === "codex") setCodexEffort(next)
        else if (next !== "ultra") (effortProfile === "claude56" ? setClaude56Effort : setClaudeEffort)(next)
        setError("")
      }}
      focusEditor={focusEditor} />
  </>

  return (
    <main className="stage" ref={panel} onKeyDown={keyDown}
      onMouseDown={event => { if (event.target === event.currentTarget) hide() }}>
      <div className="palette">
        <header data-tauri-drag-region="">
          {settings ? (
            <Button icon={<ArrowLeft />} variant="ghost" size="sm" ref={back}
              aria-label="Back" className="icon-btn back" onClick={() => setSettings(false)} />
          ) : <img alt="" className="app-icon" src={logo} draggable={false} />}
          <h1 data-tauri-drag-region="">{settings ? "Settings" : "BetterPrompt"}</h1>
          {!settings && result !== null ? (
            <div role="group" aria-label="Version" className="versions">
              {["Original", "Improved"].map((name, i) => <button key={name}
                aria-pressed={showResult === Boolean(i)} disabled={working || voice.active}
                onClick={() => { setShowResult(Boolean(i)); setCopied(false); setError("") }}>
                {name}
              </button>)}
            </div>
          ) : !settings && status?.registered ? (
            <Tip label="Change shortcut">
              <button className="shortcut" aria-label="Customize shortcut" onClick={() => openSettings()}>
                <Keys combo={status.shortcut} />
              </button>
            </Tip>
          ) : null}
          <div className="header-actions">
            {!settings && <>
              {showResult && rewrite?.reframe && <ReframeInfo notes={rewrite.reframe} />}
              {showResult && rewrite ? <ResearchInfo research={rewrite.research} sources={rewrite.sources} />
                : <Tip label={researchEnabled ? "Web research on · Click to turn off" : "Web research off · Click to turn on"}>
                    <Button size="sm" variant="ghost" className="icon-btn research-toggle" disabled={working}
                      icon={researchEnabled ? <Globe /> : <GlobeOff />} aria-label="Automatic web research"
                      aria-pressed={researchEnabled} onClick={toggleResearch} />
                  </Tip>}
              {(draft || result !== null) && <IconButton icon={<SquarePen />} label="New prompt"
                tip="New prompt · Ctrl + N" disabled={working || voice.active} onClick={reset} />}
              <IconButton icon={<Gear />} label="Settings" tip="Settings · Ctrl + ,"
                onClick={() => openSettings()} />
              <span className="divider" />
            </>}
            <IconButton icon={<X />} label="Hide" tip="Hide · Esc" onClick={hide} />
          </div>
        </header>

        {settings ? (
          <Settings status={status} refresh={refresh} theme={theme} onTheme={setTheme}
            researchEnabled={researchEnabled} toggleResearch={toggleResearch}
            setupVoice={setupVoice} dictationLanguage={dictationLanguage} onDictationLanguage={setDictationLanguage} />
        ) : (
          <>
            <section className="composer" aria-label="Edit prompt" data-effort={request?.effort}>
              <textarea key={showResult ? "result" : "draft"} ref={editor} dir="auto" rows={3}
                readOnly={working} value={current} spellCheck={false} autoComplete="off"
                aria-label={showResult ? "Improved prompt" : "Your prompt"}
                placeholder={voice.phase === "recording" ? "Speak now …" : "Type or paste a prompt …"}
                onChange={event => {
                  voice.manualEdit()
                  if (showResult && rewrite) setRewrite({ ...rewrite, text: event.target.value })
                  else setDraft(event.target.value)
                  setCopied(false)
                  setError("")
                }}
              />
              <div className="toolbar">
                {request ? <>
                  <ThinkingStatus request={request} />
                  <Button size="sm" variant="secondary" className="submit" icon={<Square fill="currentColor" />}
                    onClick={() => void desktop.cancel()}>Stop</Button>
                </> : showResult ? <>
                  <div className="pickers result-pickers">
                    {generationControls}
                    <Button variant="ghost" size="sm" icon={<RotateCcw />} disabled={!canSend}
                      onClick={() => void submit()}>
                      {generatedFor === target ? "Improve again" : "Improve for " + targets[target]}
                    </Button>
                  </div>
                  <Button size="sm" className="submit" icon={copied ? <Check /> : <Copy />}
                    disabled={!result?.trim()} onClick={() => void copy(false)}>
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </> : <>
                  <div className="pickers">
                    {generationControls}
                    <Choice label="Output language" value={language} options={languages}
                      icon={<Languages />} change={key => {
                        setLanguage(key); setError(""); editor.current?.focus()
                      }} />
                  </div>
                  <div className="draft-actions">
                    <VoiceControl phase={voice.phase} subscribeLevel={voice.subscribeLevel}
                      onStart={toggleVoice} onCancel={cancelVoice} onAccept={voice.accept} />
                    {!voice.active && <Button className="submit" size="sm" disabled={!canSend}
                      iconRight={<CornerDownLeft />} onClick={() => void submit()}>Improve</Button>}
                  </div>
                </>}
              </div>
            </section>
            {warning && <Notice text={warning} dismiss={error ? () => setError("") : undefined} />}
            {!warning && shortcutBusy && <Notice text={message("shortcutBusy")} />}
            <footer>
              <div className="routing">
                <span className="cli" title={native ? "The selected model uses your local " + providers[provider] : undefined}>
                  <span className="dot" data-status={working ? "working" : available ? "ready" : "offline"} />
                  {native ? providers[provider] : "Desktop preview"}
                </span>
                <TargetPicker value={target} change={setTarget} disabled={working} focusEditor={focusEditor} />
              </div>
              <div className="hints">
                {voice.active ? <>
                  <span className="voice-hint" title={"Dictation language · " + dictationLanguages[dictationLanguage]}>
                    {voice.phase === "connecting" ? "Connecting …"
                      : voice.phase === "finishing" ? "Finishing …" : "Deepgram"}
                  </span>
                  {voice.phase === "recording" && <span><Keys combo="↵" /> Accept</span>}
                  <span><Keys combo="Esc" /> Cancel</span>
                </> : working ? <span><Keys combo="Esc" /> Cancel</span>
                  : showResult ? <span><Keys combo="Ctrl+↵" /> Copy and hide</span>
                  : <>
                      {draft.length >= MAX_LENGTH * 0.9 && <span>{draft.length.toLocaleString("en-US")} / 32,000</span>}
                      <span className="break-hint"><Keys combo="Shift+↵" /> New line</span>
                      <span><Keys combo="Esc" /> Hide</span>
                    </>}
              </div>
            </footer>
            <span className="sr-only" role="status">{copied ? "Prompt copied" :
              showResult && !working ? "The improved prompt is ready" : ""}</span>
          </>
        )}
      </div>
    </main>
  )
}
