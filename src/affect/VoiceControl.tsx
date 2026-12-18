/* Affect UI, via BetterC0de. See licenses/. */
import { useEffect, useState } from "react"
import { Check, Mic, X } from "lucide-react"
import { Tip } from "../controls"
import type { LevelListener } from "./dictation-meter"
import "./voice-input-control.css"

type VoiceControlProps = {
  phase: "idle" | "connecting" | "recording" | "finishing"
  subscribeLevel: (listener: LevelListener) => () => void
  onStart: () => void
  onCancel: () => void
  onAccept: () => void
  disabled?: boolean
}

const silence = Array<number>(16).fill(0)

// Keep the rolling waveform local so a level change never rerenders the editor.
function DictationMeter({ subscribeLevel }: Partial<Pick<VoiceControlProps, "subscribeLevel">>) {
  const [history, setHistory] = useState(silence)
  useEffect(() => subscribeLevel?.(level => {
    setHistory(previous => [...previous.slice(1), level])
  }), [subscribeLevel])

  return (
    <span data-dictation-meter="" role="meter" aria-label="Mikrofonpegel"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(history.at(-1)! * 100)}>
      {history.map((level, index) => (
        <i key={index} aria-hidden="true" style={{ transform: `scaleY(${0.14 + level * 0.86})` }} />
      ))}
    </span>
  )
}

function Bars() {
  return (
    <svg data-dictation-spinner="" aria-hidden="true" width="15" height="15"
      viewBox="0 0 24 24" fill="currentColor">
      <rect x="1" y="1" width="6" height="22" />
      <rect x="9" y="1" width="6" height="22" />
      <rect x="17" y="1" width="6" height="22" />
    </svg>
  )
}

export function VoiceControl({
  phase, subscribeLevel, onStart, onCancel, onAccept, disabled,
}: VoiceControlProps) {
  if (phase === "idle") {
    return (
      <Tip label="Diktieren · Strg + M">
        <button type="button" className="dictation-button" data-variant="ghost" data-size="icon-sm"
          aria-label="Diktieren" aria-keyshortcuts="Control+M" onClick={onStart} disabled={disabled}>
          <Mic size={16} aria-hidden="true" />
        </button>
      </Tip>
    )
  }

  const pending = phase === "connecting" ? "Mikrofon wird verbunden"
    : phase === "finishing" ? "Diktat wird abgeschlossen" : null
  return (
    <div data-dictation-controls={phase} role="group" aria-label="Diktat"
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault()
          event.stopPropagation()
          onCancel()
        }
      }}>
      <span className="sr-only" role="status">{pending ?? "Aufnahme läuft"}</span>
      <DictationMeter subscribeLevel={pending ? undefined : subscribeLevel} />
      <Tip label="Diktat abbrechen · Esc">
        <button type="button" className="dictation-button" data-variant="ghost" data-size="icon-sm"
          aria-label="Diktat abbrechen" aria-keyshortcuts="Escape" onClick={onCancel}>
          <X aria-hidden="true" />
        </button>
      </Tip>
      <Tip label={pending ?? "Diktat übernehmen · Enter"}>
        <button type="button" className="dictation-button" data-variant="default" data-size="icon-sm"
          aria-label={pending ?? "Diktat übernehmen"} aria-keyshortcuts="Enter"
          onClick={onAccept} disabled={!!pending}>
          {pending ? <Bars /> : <Check aria-hidden="true" />}
        </button>
      </Tip>
    </div>
  )
}
