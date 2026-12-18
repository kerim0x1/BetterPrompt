import { useRef, type KeyboardEvent } from "react"
import * as Menu from "@radix-ui/react-dropdown-menu"
import { Check, ChevronDown } from "lucide-react"
import openai from "./affect/openai.svg"
import claude from "./affect/claude.svg"
import {
  models, providerFor, providers, targets, type Model, type Provider, type Target,
} from "./desktop"

const modelKeys = Object.keys(models) as Model[]
const providerKeys = Object.keys(providers) as Provider[]
const targetKeys = Object.keys(targets) as Target[]

// Radix handles vertical arrows and typeahead. Also allow moving between CLI columns.
function moveAcross(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
  const next = event.key === "ArrowRight" ? 1 : 0
  const groups = event.currentTarget.querySelectorAll<HTMLElement>(".model-columns > [role=group]")
  const destination = groups[next]
  if (!destination || destination.contains(event.target as Node)) return
  const current = groups[1 - next].querySelectorAll('[role="menuitemradio"]')
  const index = Array.from(current).findIndex(item => item === event.target)
  const choices = destination.querySelectorAll<HTMLElement>('[role="menuitemradio"]')
  event.preventDefault()
  choices[Math.max(0, Math.min(index, choices.length - 1))]?.focus()
}

export function ProviderMark({ provider }: { provider: Provider }) {
  return <img className="provider-mark" data-provider={provider} draggable={false}
    alt="" src={provider === "claude" ? claude : openai} />
}

export function ModelPicker({ value, change, focusEditor }: {
  value: Model
  change: (key: Model) => void
  focusEditor: () => void
}) {
  const selected = useRef(false)
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button className="picker model-picker" type="button" aria-label={"Modell, " + models[value]}>
          <ProviderMark provider={providerFor(value)} />
          <span>{models[value]}</span>
          <ChevronDown className="chevron" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="choice-menu model-menu" side="top" align="start"
          sideOffset={6} collisionPadding={14} loop onKeyDown={moveAcross}
          onCloseAutoFocus={event => {
            if (selected.current) {
              selected.current = false
              event.preventDefault()
              focusEditor()
            }
          }}>
          <Menu.RadioGroup className="model-columns" value={value}
            onValueChange={key => {
              selected.current = true
              change(key as Model)
            }}>
            {providerKeys.map(provider =>
              <Menu.Group key={provider} aria-label={providers[provider]}>
                <Menu.Label className="choice-label">
                  <ProviderMark provider={provider} />{providers[provider]}
                </Menu.Label>
                {modelKeys.filter(key => providerFor(key) === provider).map(key =>
                  <Menu.RadioItem key={key} value={key} className="choice"
                    textValue={models[key]} aria-label={models[key]}>
                    {models[key]}
                    <Menu.ItemIndicator className="model-check">
                      <Check size={14} strokeWidth={2} />
                    </Menu.ItemIndicator>
                  </Menu.RadioItem>,
                )}
              </Menu.Group>,
            )}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function TargetPicker({ value, change, disabled, focusEditor }: {
  value: Target
  change: (target: Target) => void
  disabled: boolean
  focusEditor: () => void
}) {
  return (
    <div className="target-picker" role="radiogroup" aria-label="Optimieren für">
      <span>Optimieren für</span>
      <div className="target-options">
        {targetKeys.map(target =>
          <label key={target}>
            <input type="radio" name="target" checked={target === value} disabled={disabled}
              value={target} onChange={() => change(target)}
              onClick={event => { if (event.detail > 0) focusEditor() }} />
            <ProviderMark provider={target} />{targets[target]}
          </label>,
        )}
      </div>
    </div>
  )
}
