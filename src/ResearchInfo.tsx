import { useEffect, useState } from "react"
import * as Popover from "@radix-ui/react-popover"
import { Check, Copy, Globe, GlobeOff, X } from "lucide-react"
import { Button } from "./affect/button"
import { IconButton, Tip } from "./controls"
import { message, type Rewrite } from "./desktop"
import "./research-info.css"

const labels = {
  used: "Webrecherche",
  unconfirmed: "Keine bestätigte Websuche",
  protected: "Websuche deaktiviert",
}

function Source({ url, number }: { url: string; number: number }) {
  const [feedback, setFeedback] = useState<"copied" | "failed" | null>(null)

  useEffect(() => {
    if (feedback !== "copied") return
    const timer = window.setTimeout(() => setFeedback(null), 1800)
    return () => window.clearTimeout(timer)
  }, [feedback])

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setFeedback("copied")
    } catch {
      setFeedback("failed")
    }
  }

  return (
    <li>
      <bdi dir="ltr">{url}</bdi>
      <IconButton icon={feedback === "copied" ? <Check /> : <Copy />}
        label={`URL der Quelle ${number} kopieren`} tip={feedback === "copied" ? "Kopiert" : "URL kopieren"}
        onClick={copy} />
      <span role="status" className={feedback === "failed" ? "research-error" : "sr-only"}>
        {feedback === "failed" ? message("clipboard") : feedback === "copied" ? "URL kopiert" : ""}
      </span>
    </li>
  )
}

export function ResearchInfo({ research, sources }: Pick<Rewrite, "research" | "sources">) {
  if (research === "off") return null
  const label = labels[research]
  const Icon = research === "protected" ? GlobeOff : Globe
  const urls = research === "used" ? [...new Set(sources)].slice(0, 4) : []

  return (
    <Popover.Root>
      <Tip label={label}>
        <Popover.Trigger asChild>
          <Button variant="ghost" size="sm" className="icon-btn" icon={<Icon />}
            aria-label={label} data-research={research} />
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content side="bottom" align="end" sideOffset={7} collisionPadding={14}
          className="research-panel" data-research-popover="">
          <div className="research-heading">
            <Icon size={16} aria-hidden="true" />
            <Popover.Title asChild><strong>{label}</strong></Popover.Title>
            <Popover.Close asChild>
              <Button variant="ghost" size="sm" className="icon-btn" icon={<X />} aria-label="Schließen" />
            </Popover.Close>
          </div>
          <Popover.Description>
            {research === "protected" && "BetterPrompt hat die Websuche lokal deaktiviert. Dein Prompt könnte sensible Daten enthalten oder eine Websuche ausschließen."}
            {research === "unconfirmed" && "Die CLI hat für diesen Prompt keine Websuche gemeldet."}
            {research === "used" && (urls.length
              ? `Websuche bestätigt · ${urls.length} ${urls.length === 1 ? "Quelle" : "Quellen"}`
              : "Websuche bestätigt. Die CLI hat keine Quellen angegeben.")}
          </Popover.Description>
          {urls.length > 0 && (
            <ul aria-label="Quellen" tabIndex={0}>
              {urls.map((url, i) => <Source key={url} url={url} number={i + 1} />)}
            </ul>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
