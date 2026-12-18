import { type ReactElement, useEffect, useState } from "react"
import * as Menu from "@radix-ui/react-dropdown-menu"
import * as Tooltip from "@radix-ui/react-tooltip"
import { AlertCircle, Check, ChevronDown, X } from "lucide-react"
import { Button } from "./affect/button"

export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" collisionPadding={14} sideOffset={7} side="bottom">
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export function IconButton({ icon, label, onClick, disabled, tip }: {
  icon: ReactElement
  label: string
  tip?: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Tip label={tip ?? label}>
      <Button variant="ghost" size="sm" className="icon-btn" icon={icon}
        aria-label={label} onClick={onClick} disabled={disabled} />
    </Tip>
  )
}

const keyNames: Record<string, string> = {
  Ctrl: "Strg", Shift: "Shift", Super: "Win", Space: "Leertaste",
}

export function Keys({ combo }: { combo: string }) {
  return (
    <span className="keys">
      {combo.split("+").map(key => <kbd key={key}>{keyNames[key] ?? key}</kbd>)}
    </span>
  )
}

export function Choice<K extends string>({ label, value, options, icon, change, side = "top" }: {
  label: string
  value: K
  options: Record<K, string>
  icon?: ReactElement
  change: (key: K) => void
  side?: "top" | "bottom"
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button className="picker" type="button" aria-label={label + ", " + options[value]}>
          {icon}<span>{options[value]}</span><ChevronDown className="chevron" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="choice-menu" side={side} align={icon ? "start" : "end"}
          sideOffset={6} collisionPadding={21} loop>
          <Menu.Label className="choice-label">{label}</Menu.Label>
          <Menu.RadioGroup value={value} onValueChange={(key) => change(key as K)}>
            {(Object.keys(options) as K[]).map(key =>
              <Menu.RadioItem key={key} value={key} className="choice">
                {options[key]}
                <Menu.ItemIndicator><Check size={15} strokeWidth={2} /></Menu.ItemIndicator>
              </Menu.RadioItem>,
            )}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function Notice({ text, dismiss }: { text: string; dismiss?: () => void }) {
  return (
    <div role="alert" className="notice">
      <AlertCircle size={16} /><span>{text}</span>
      {dismiss && <IconButton icon={<X />} label="Hinweis schließen" onClick={dismiss} />}
    </div>
  )
}

// Only UI preferences go to disk. Text and results live in the current window.
export function usePreference<K extends string>(
  key: string, options: Record<K, string>, fallback: NoInfer<K>, legacy?: Record<string, NoInfer<K>>,
) {
  const [value, setValue] = useState<K>(() => {
    try {
      const stored = localStorage.getItem(key)
      if (stored && Object.hasOwn(options, stored)) return stored as K
      if (stored && legacy && Object.hasOwn(legacy, stored)) return legacy[stored]
    } catch { /* Continue with the in-memory preference. */ }
    return fallback
  })
  useEffect(() => {
    try { localStorage.setItem(key, value) } catch { /* Storage is optional. */ }
  }, [key, value])
  return [value, setValue] as const
}
