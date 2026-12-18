import { createRoot } from "react-dom/client"
import * as Tooltip from "@radix-ui/react-tooltip"
import { App } from "./App"
import "@fontsource-variable/inter"
import "./style.css"

createRoot(document.getElementById("root")!).render(
  <Tooltip.Provider delayDuration={450} skipDelayDuration={200}>
    <App />
  </Tooltip.Provider>,
)
