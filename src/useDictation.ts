import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { watchMicrophoneLevel, type LevelListener } from "./affect/dictation-meter"
import { desktop, message, native, type DictationEvent, type DictationLanguage } from "./desktop"

type Phase = "idle" | "connecting" | "recording" | "finishing"
type Selection = { start: number; end: number }
type Preview = { text: string; caret: number }
type Capture = {
  id: string
  original: string
  selection: Selection
  stream?: MediaStream
  recorder?: MediaRecorder
  stopMeter?: () => void
  timer?: number
  requested?: boolean
  finishing?: boolean
  committed: string
  interim: string
}

function joinSpeech(left: string, right: string) {
  if (!left || !right || /[\s([{„“/]$/u.test(left) || /^[\s,.:;!?…)\]}]/u.test(right)) return left + right
  return left + " " + right
}

function previewOf(capture: Capture): Preview | null {
  const { original, selection: { start, end }, committed, interim } = capture
  const speech = joinSpeech(committed, interim)
  if (!speech) return null
  const before = joinSpeech(original.slice(0, start), speech)
  return { text: joinSpeech(before, original.slice(end)), caret: before.length }
}

function stopTracks(stream?: MediaStream) {
  stream?.getTracks().forEach(track => track.stop())
}

function release(capture: Capture, cancel: boolean) {
  window.clearTimeout(capture.timer)
  const recorder = capture.recorder
  if (recorder) {
    recorder.ondataavailable = recorder.onstop = recorder.onerror = null
    if (recorder.state !== "inactive") recorder.stop()
  }
  capture.stopMeter?.()
  stopTracks(capture.stream)
  if (cancel && capture.requested) void desktop.cancelDictation(capture.id).catch(() => {})
}

function voiceError(error: unknown) {
  if (error instanceof DOMException) {
    return ["NotAllowedError", "SecurityError"].includes(error.name) ? "voicePermission" : "voiceAudio"
  }
  return typeof error === "string" && error.startsWith("voice") ? error : "voiceNetwork"
}

export function useDictation(
  editor: RefObject<HTMLTextAreaElement | null>,
  setDraft: (value: string) => void,
  setError: (message: string) => void,
) {
  const active = useRef<Capture | null>(null)
  const selectionAfter = useRef<Selection | null>(null)
  const meter = useRef<LevelListener | null>(null)
  const [phase, setPhase] = useState<Phase>("idle")
  const [preview, setPreview] = useState<Preview | null>(null)
  const subscribeLevel = useCallback((listener: LevelListener) => {
    meter.current = listener
    return () => { if (meter.current === listener) meter.current = null }
  }, [])

  // Keep the original in App untouched until the user accepts. Manual typing
  // takes ownership of the visible text and cancels all further speech events.
  const end = useCallback((capture: Capture, outcome: "cancel" | "edit" | "done" | "error", reason?: unknown) => {
    if (active.current !== capture) return
    active.current = null
    release(capture, outcome !== "done")
    setPreview(null)
    setPhase("idle")
    if (outcome === "edit") return
    const accepted = outcome === "done" ? previewOf(capture) : null
    if (accepted) setDraft(accepted.text)
    selectionAfter.current = accepted ? { start: accepted.caret, end: accepted.caret } : capture.selection
    if (outcome === "error" && reason !== "cancelled") setError(message(voiceError(reason)))
    if (outcome === "done" && !accepted) setError(message("voiceEmpty"))
  }, [setDraft, setError])

  const cancel = useCallback(() => {
    if (active.current) end(active.current, "cancel")
  }, [end])

  function manualEdit() {
    if (active.current) end(active.current, "edit")
  }

  useLayoutEffect(() => {
    const field = editor.current
    if (preview && field) {
      field.setSelectionRange(preview.caret, preview.caret)
      if (preview.caret === preview.text.length) field.scrollTop = field.scrollHeight
    } else if (selectionAfter.current) {
      const { start, end } = selectionAfter.current
      selectionAfter.current = null
      field?.focus({ preventScroll: true })
      field?.setSelectionRange(start, end)
    }
  }, [preview, phase, editor])

  const receive = useCallback(({ id, kind, text }: DictationEvent) => {
    const capture = active.current
    if (capture?.id !== id) return
    const fail = (error: unknown) => end(capture, "error", error)
    if (kind === "error") return fail(text)
    if (kind === "done") return end(capture, "done")
    if (kind === "interim" || kind === "final") {
      if (kind === "final") capture.committed = joinSpeech(capture.committed, text.trim())
      capture.interim = kind === "interim" ? text.trim() : ""
      setPreview(previewOf(capture))
      return
    }
    if (kind !== "ready" || capture.recorder || !capture.stream) return
    window.clearTimeout(capture.timer)
    try {
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus" : "audio/webm"
      const recorder = capture.recorder = new MediaRecorder(capture.stream, { mimeType })
      // Encode and deliver blobs in order, including the final ondataavailable
      // dispatched by stop(). Never retain an entire recording in memory.
      let pending = Promise.resolve()
      let queued = 0
      recorder.ondataavailable = ({ data }) => {
        if (!data.size || active.current !== capture) return
        if (++queued > 32) return fail("voiceNetwork")
        pending = pending.then(async () => {
          const bytes = await data.arrayBuffer()
          if (active.current === capture) await desktop.dictationAudio(id, bytes)
          queued--
        }).catch(fail)
      }
      recorder.onerror = () => fail("voiceAudio")
      recorder.onstop = () => {
        if (!capture.finishing) return fail("voiceAudio")
        void pending.then(() => {
          if (active.current === capture) return desktop.finishDictation(id)
        }).catch(fail)
      }
      recorder.start(100)
      capture.stopMeter = watchMicrophoneLevel(capture.stream, level => meter.current?.(level))
      setPhase("recording")
    } catch {
      fail("voiceAudio")
    }
  }, [end])

  useEffect(() => {
    if (!native) return
    const onMessage = desktop.onDictation(receive)
    const onHide = desktop.onHide(cancel)
    const visibility = () => { if (document.hidden) cancel() }
    document.addEventListener("visibilitychange", visibility)
    window.addEventListener("pagehide", cancel)
    return () => {
      if (active.current) release(active.current, true)
      active.current = null
      document.removeEventListener("visibilitychange", visibility)
      window.removeEventListener("pagehide", cancel)
      void onMessage.then(off => off())
      void onHide.then(off => off())
    }
  }, [cancel, receive])

  async function start(language: DictationLanguage) {
    const field = editor.current
    if (!field || active.current) return
    if (!native) return setError(message("voiceBrowser"))
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return setError(message("voiceAudio"))
    }
    const capture: Capture = {
      id: crypto.randomUUID(), original: field.value, committed: "", interim: "",
      selection: { start: field.selectionStart, end: field.selectionEnd },
    }
    active.current = capture
    setError("")
    setPhase("connecting")
    field.focus({ preventScroll: true })
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      } })
      if (active.current !== capture) return stopTracks(stream)
      capture.stream = stream
      const track = stream.getAudioTracks()[0]
      if (!track || track.readyState !== "live") throw "voiceAudio"
      track.onended = () => { if (!capture.finishing) end(capture, "error", "voiceAudio") }
      capture.timer = window.setTimeout(() => end(capture, "error", "voiceTimeout"), 13_000)
      capture.requested = true
      await desktop.beginDictation(capture.id, language)
      if (active.current !== capture) void desktop.cancelDictation(capture.id).catch(() => {})
    } catch (reason) {
      end(capture, "error", reason)
    }
  }

  function accept() {
    const capture = active.current
    if (!capture || capture.finishing || capture.recorder?.state !== "recording") return
    capture.finishing = true
    setPhase("finishing")
    capture.timer = window.setTimeout(() => end(capture, "error", "voiceTimeout"), 10_000)
    capture.recorder.stop()
    capture.stopMeter?.()
    capture.stopMeter = undefined
    stopTracks(capture.stream)
  }

  return { phase, active: phase !== "idle", preview: preview?.text, subscribeLevel, start, accept, cancel, manualEdit }
}
