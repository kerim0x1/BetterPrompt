/* Adapted from BetterC0de's Affect thinking-effort-slider and reasoning-level-icon. */
import { useEffect, useId, useRef, useState, type CSSProperties } from "react"
import * as Popover from "@radix-ui/react-popover"
import * as Slider from "@radix-ui/react-slider"
import { Brain, ChevronDown, RotateCcw } from "lucide-react"
import { ThinkingLoader } from "./affect/thinking-loader"
import { ProviderMark } from "./Models"
import {
  claudeEfforts, defaultEfforts, effortProfileFor, efforts, models, providerFor, type Effort, type Model,
} from "./desktop"
import "./thinking.css"

const levelsByProvider: Record<"codex" | "claude", Effort[]> = {
  codex: Object.keys(efforts) as Effort[],
  claude: Object.keys(claudeEfforts) as Effort[],
}
const explanations: Record<Effort, string> = {
  low: "Fast, for simple rewording.",
  medium: "For everyday tasks with few requirements.",
  high: "Thorough, for complex requirements.",
  xhigh: "For difficult tasks with several steps.",
  max: "Maximum depth for demanding prompts.",
  ultra: "Codex can bring in more agents to review the wording.",
}

function LevelIcon({ level, model, active = false }: { level: Effort; model: Model; active?: boolean }) {
  const levels = levelsByProvider[providerFor(model)]
  const count = Math.max(1, Math.ceil(levels.indexOf(level) / (levels.length - 1) * 4))
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeLinecap="round" className="level-icon">
      {[6, 10, 14, 18].map((height, bar) => (
        <path key={height} d={"M" + (4.5 + bar * 5) + " 21v-" + height}
          opacity={active || bar < count ? 1 : .25} />
      ))}
    </svg>
  )
}

type PickerProps = {
  model: Model
  value: Effort
  onChange: (value: Effort) => void
  focusEditor: () => void
}

export function ThinkingPicker({ model, value, onChange, focusEditor }: PickerProps) {
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState<Effort | null>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const returnToEditor = useRef(false)
  const descriptionId = useId()
  const levels = levelsByProvider[providerFor(model)]
  const maxLevel = levels.length - 1
  const fallback = defaultEfforts[effortProfileFor(model)]
  const resetLabel = "Reset to " + efforts[fallback]
  const shown = preview ?? value
  const index = levels.indexOf(shown)

  function commit(level: Effort) {
    setPreview(null)
    onChange(level)
    thumb.current?.focus({ preventScroll: true })
  }

  return (
    <Popover.Root open={open} onOpenChange={next => {
      setOpen(next)
      setPreview(null)
    }}>
      <Popover.Trigger asChild>
        <button type="button" className="picker thinking-trigger" data-effort={value}
          aria-label={"Thinking, " + efforts[value]} title={"Thinking · " + efforts[value]}>
          <LevelIcon level={value} model={model} /><span>{efforts[value]}</span><ChevronDown className="chevron" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content side="top" sideOffset={8} align="end"
          collisionPadding={{ top: 12, left: window.innerWidth < 576 ? 16 : 36, right: 14 }}
          data-thinking-popover="" data-effort={shown} aria-label="Thinking"
          className="thinking-panel"
          style={{ "--steps": levels.length } as CSSProperties}
          onOpenAutoFocus={event => {
            event.preventDefault()
            thumb.current?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={event => {
            if (returnToEditor.current) {
              event.preventDefault()
              returnToEditor.current = false
              focusEditor()
            }
          }}>
          <div className="thinking-heading">
            <Brain aria-hidden="true" size={17} />
            <strong>Thinking</strong>
            <span>{models[model]}</span>
            <button type="button" aria-label={resetLabel} title={resetLabel}
              disabled={shown === fallback} onClick={() => commit(fallback)}>
              <RotateCcw size={13} /> Reset
            </button>
          </div>
          <Slider.Root min={0} max={maxLevel} step={1} value={[index]}
            className="thinking-slider"
            onValueChange={([i]) => setPreview(levels[i])}
            onValueCommit={([i]) => commit(levels[i])}
            onPointerCancel={() => setPreview(null)}>
            <Slider.Track className="thinking-track">
              <Slider.Range className="thinking-range" />
              <span className="thinking-dots" aria-hidden="true">
                {levels.map((level, i) => <i key={level} data-filled={i < index} />)}
              </span>
            </Slider.Track>
            <Slider.Thumb ref={thumb} className="thinking-thumb" aria-label="Thinking level"
              aria-valuetext={efforts[shown]} aria-describedby={descriptionId}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  returnToEditor.current = true
                  setPreview(null)
                  setOpen(false)
                }
              }} />
          </Slider.Root>
          <div className="thinking-labels">
            {levels.map(level => (
              <button type="button" key={level} tabIndex={-1}
                aria-pressed={shown === level} onClick={() => commit(level)}>
                {efforts[level]}
              </button>
            ))}
          </div>
          <p id={descriptionId}>{explanations[shown]}</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export type ActiveRequest = {
  model: Model
  effort: Effort
  started: number
}

export function ThinkingStatus({ request }: { request: ActiveRequest }) {
  const { model, effort, started } = request
  const [seconds, setSeconds] = useState(() => Math.floor((performance.now() - started) / 1000))
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - started) / 1000))
    }, 1000)
    return () => clearInterval(timer)
  }, [started])

  return (
    <div className="thinking-status" data-effort={effort}>
      <span className="running-model"><ProviderMark provider={providerFor(model)} />{models[model]}</span>
      <ThinkingLoader icon={<LevelIcon level={effort} model={model} active />} size="sm" variant="plain"
        phases={["Thinking · " + efforts[effort]]} />
      <span className="elapsed" aria-hidden="true">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
    </div>
  )
}
