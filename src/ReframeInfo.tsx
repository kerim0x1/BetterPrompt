import * as Popover from "@radix-ui/react-popover"
import { Sparkles, X } from "lucide-react"
import { Button } from "./affect/button"
import { Tip } from "./controls"
import type { Reframe } from "./desktop"
import "./research-info.css"

export function ReframeInfo({ notes }: { notes: Reframe }) {
  const extras = [
    { title: "Could also mean", lines: notes.also },
    { title: "Worth deciding", lines: notes.missing },
  ].filter(({ lines }) => lines.length > 0)

  return (
    <Popover.Root>
      <Tip label="What Reframe understood">
        <Popover.Trigger asChild>
          <Button variant="ghost" size="sm" className="icon-btn reframe-info" icon={<Sparkles />}
            aria-label="What Reframe understood" />
        </Popover.Trigger>
      </Tip>
      <Popover.Portal>
        <Popover.Content side="bottom" align="end" sideOffset={7} collisionPadding={14}
          className="research-panel reframe-panel" data-reframe-popover="">
          <div className="research-heading">
            <Sparkles size={16} aria-hidden="true" />
            <Popover.Title asChild><strong>Understood as</strong></Popover.Title>
            <Popover.Close asChild>
              <Button variant="ghost" size="sm" className="icon-btn" icon={<X />} aria-label="Close" />
            </Popover.Close>
          </div>
          <div className="reframe-notes" tabIndex={0} role="group" aria-label="Notes">
            {notes.goal && <Popover.Description dir="auto">{notes.goal}</Popover.Description>}
            {notes.terms.length > 0 && <dl aria-label="Terms used">
              {notes.terms.map(({ name, meaning }) => <div key={name}>
                <dt dir="auto">{name}</dt><dd dir="auto">{meaning}</dd>
              </div>)}
            </dl>}
            {extras.map(({ title, lines }) => <section key={title} aria-label={title}>
              <strong>{title}</strong>
              {lines.map(line => <p key={line} dir="auto">{line}</p>)}
            </section>)}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
