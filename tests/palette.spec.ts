import { expect, test, type Page } from "@playwright/test"
import type { Rewrite } from "../src/desktop"

type Request = { prompt: string; language: string; model: string; effort: string; target: "codex" | "claude"; research: boolean }
type Availability = { codexAvailable?: boolean; claudeAvailable?: boolean }
declare global {
  interface Window {
    testHost: {
      requests: Request[]
      hidden: number
      height: number
      finish: (text: string, research?: Rewrite["research"], sources?: string[], reframe?: Rewrite["reframe"]) => void
      fail: (code: string) => void
    }
  }
}

// Replace only the desktop bridge. No CLI calls, global hotkeys or real clipboard changes.
async function start(page: Page, availability: Availability = {}) {
  await page.addInitScript(({ codexAvailable, claudeAvailable }) => {
    const host: Window["testHost"] = window.testHost = {
      requests: [] as Request[], hidden: 0, height: 0,
      finish: (_: string) => {}, fail: (_: string) => {},
    }
    Object.assign(window, {
      isTauri: true,
      __TAURI_INTERNALS__: {
        transformCallback: () => 1,
        invoke: async (name: string, args: Request & { height: number }) => {
          switch (name) {
            case "plugin:event|listen": return 1
            case "status":
              return { shortcut: "Ctrl+O", registered: true, codexAvailable, claudeAvailable, autostart: false }
            case "resize_palette": host.height = args.height; return
            case "hide_palette": host.hidden++; return
            case "enhance":
              host.requests.push(args)
              return new Promise<Rewrite>((resolve, reject) => {
                host.finish = (text, research = args.research ? "unconfirmed" : "off", sources = [], reframe = null) =>
                  resolve({ text, research, sources, reframe })
                host.fail = reject
              })
            case "cancel": host.fail("cancelled"); return
            default: throw new Error("Unexpected desktop command " + name)
          }
        },
      },
    })
  }, { codexAvailable: true, claudeAvailable: true, ...availability })
  await page.goto("/")
  await expect(page.getByRole("textbox")).toBeFocused()
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => page.evaluate(() => window.testHost.height)).toBeGreaterThan(200)
  const { width } = page.viewportSize()!
  await page.setViewportSize({ width, height: await page.evaluate(() => window.testHost.height) })
}

const openThinking = async (page: Page) => {
  await page.getByRole("button", { name: /^Thinking, / }).click()
  const slider = page.getByRole("slider")
  await expect(slider).toBeFocused()
  return slider
}

const target = (page: Page, name: "Codex" | "Claude") =>
  page.getByRole("radiogroup", { name: "Optimize for" }).getByRole("radio", { name, exact: true })

const modelPicker = (page: Page) => page.getByRole("button", { name: /^Model, / })

async function selectModel(page: Page, name: string) {
  await modelPicker(page).click()
  await page.getByRole("menuitemradio", { name, exact: true }).click()
  await expect(modelPicker(page)).toHaveAccessibleName("Model, " + name)
  // The closing menu returns focus a moment later. Reopening before that would dismiss the new menu.
  await expect(page.getByRole("textbox")).toBeFocused()
}

test("BetterPrompt opens ready for input with the registered Ctrl+O shortcut", async ({ page }) => {
  await start(page)
  await expect(page).toHaveTitle("BetterPrompt")
  await expect(page.getByRole("heading", { level: 1, name: "BetterPrompt", exact: true })).toBeVisible()
  await expect(page.getByRole("textbox")).toBeEditable()
  const shortcut = page.getByRole("button", { name: "Customize shortcut" })
  await expect(shortcut).toBeVisible()
  await expect(shortcut.locator("kbd")).toHaveText(["Ctrl", "O"])
})

test("web research defaults on and the same opt-out applies to both CLI models after reload", async ({ page }) => {
  await start(page)
  await page.setViewportSize({ width: 720, height: 685 })
  const globe = page.getByRole("button", { name: "Automatic web research" })
  await expect(globe).toHaveAttribute("aria-pressed", "true")
  await globe.click()
  await page.reload()
  await expect(globe).toHaveAttribute("aria-pressed", "false")
  await selectModel(page, "Claude Sonnet 5.5")
  const draft = page.getByLabel("Your prompt")
  await draft.fill("Edit the confidential note.")
  await draft.press("Enter")
  await expect(page.locator(".thinking-status")).toBeVisible()
  expect(await page.evaluate(() => window.testHost.requests[0].research)).toBe(false)
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Settings", exact: true }).click()
  const toggle = page.getByRole("switch", { name: "Automatic web research" })
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await page.getByRole("button", { name: "Back", exact: true }).click()
  await expect(globe).toHaveAttribute("aria-pressed", "true")
})

for (const width of [720, 390]) {
  test("research sources are separate from prompt, clipboard and local storage at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 385 })
    await start(page)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async (text: string) => { document.body.dataset.clip = text },
      } })
    })
    const draft = page.getByLabel("Your prompt")
    await draft.fill("Neon at night")
    await draft.press("Enter")
    await expect(page.locator(".thinking-status")).toBeVisible()
    const urls = ["https://example.org/glow", "https://example.org/" + "glow".repeat(34)]
    const result = "Isolate the highlights before applying bloom. Keep the text crisp."
    await page.evaluate(({ result, urls }) => window.testHost.finish(result, "used", urls), { result, urls })
    await expect(page.getByLabel("Improved prompt")).toHaveValue(result)
    const info = page.getByRole("button", { name: "Web research", exact: true })
    await info.click()
    const popover = page.locator("[data-research-popover]")
    await expect(popover).toBeVisible()
    await expect(popover.getByRole("listitem")).toHaveCount(2)
    expect(await popover.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight && el.scrollWidth <= el.clientWidth
    })).toBe(true)
    await popover.getByRole("button", { name: "Copy URL of source 1" }).click()
    await expect(page.locator("body")).toHaveAttribute("data-clip", urls[0])
    await page.keyboard.press("Escape")
    await expect(popover).toBeHidden()
    await page.getByRole("button", { name: "Copy", exact: true }).click()
    await expect(page.locator("body")).toHaveAttribute("data-clip", result)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("example.org")
    await page.getByRole("button", { name: "Original", exact: true }).click()
    await expect(info).toBeHidden()
    await expect(draft).toHaveValue("Neon at night")
    expect(await page.evaluate(() => window.testHost.hidden)).toBe(0)
  })
}

for (const status of ["protected", "unconfirmed"] as const) {
  test(status + " never presents a search as confirmed", async ({ page }) => {
    await start(page)
    const draft = page.getByLabel("Your prompt")
    await draft.fill("Write a note")
    await draft.press("Enter")
    await expect(page.locator(".thinking-status")).toBeVisible()
    await page.evaluate(state => window.testHost.finish("Write a note.", state, ["https://example.org"]), status)
    await page.locator("[data-research=" + status + "]").click()
    await expect(page.locator("[data-research-popover]")).toBeVisible()
    await expect(page.getByRole("list", { name: "Sources" })).toHaveCount(0)
    await expect(page.getByLabel("Improved prompt")).toHaveValue("Write a note.")
  })
}

test("the full draft reaches the CLI and longer rewrites keep their final paragraph", async ({ page }) => {
  await start(page)
  const end = "Also, Alt+P has to keep working."
  const source = "Check all orders. " + "Details on the line items. ".repeat(1100) + end
  const expanded = "Verify each position in all orders. ".repeat(1100) + "\n\nKeep Alt+P working."
  const editor = page.getByLabel("Your prompt")
  await editor.fill(source)
  await editor.press("Enter")
  await expect(page.locator(".thinking-status")).toBeVisible()
  expect(await page.evaluate(() => window.testHost.requests[0].prompt)).toBe(source)
  await page.evaluate(text => window.testHost.finish(text), expanded)
  await expect(page.getByLabel("Improved prompt")).toHaveValue(expanded)
  await page.getByRole("button", { name: "Original", exact: true }).click()
  await expect(editor).toHaveValue(source)
})

test("an incomplete Claude response leaves the original ready for retry", async ({ page }) => {
  await start(page)
  await selectModel(page, "Claude Sonnet 5.5")
  const editor = page.getByLabel("Your prompt")
  await editor.fill("Check both cases. Please mind the last paragraph too.")
  await editor.press("Enter")
  await expect(page.locator(".thinking-status")).toBeVisible()
  await page.evaluate(() => window.testHost.fail("incomplete"))
  await expect(page.getByRole("alert")).toContainText("text limit")
  await expect(editor).toHaveValue("Check both cases. Please mind the last paragraph too.")
  await expect(editor).toBeEditable()
  await expect(page.getByLabel("Improved prompt")).toHaveCount(0)
})

test("starts at High and retains the selected effort without storing the prompt", async ({ page }) => {
  await start(page)
  const draft = page.getByRole("textbox")
  await draft.fill("Create a sketch of the moon")
  const slider = await openThinking(page)
  await expect(slider).toHaveAttribute("aria-valuetext", "High")
  await expect(page.getByLabel("Reset to High")).toBeDisabled()
  await slider.press("ArrowRight")
  await expect(slider).toHaveAttribute("aria-valuetext", "Extra High")
  await slider.press("Home")
  await expect(slider).toHaveAttribute("aria-valuetext", "Low")
  await slider.press("End")
  await expect(slider).toHaveAttribute("aria-valuetext", "Ultra")
  await slider.press("Enter")
  await expect(draft).toBeFocused()
  await page.reload()
  await expect(page.getByRole("button", { name: "Thinking, Ultra" })).toBeVisible()
  await expect(draft).toHaveValue("")
  await openThinking(page)
  await page.getByLabel("Reset to High").click()
  await expect(slider).toBeFocused()
  await expect(slider).toHaveAttribute("aria-valuetext", "High")
  await slider.press("Escape")
  await expect(slider).toBeHidden()
  expect(await page.evaluate(() => window.testHost.hidden)).toBe(0)
})

test("all six labels reach the CLI bridge and the status while running", async ({ page }) => {
  await start(page)
  const draft = page.getByRole("textbox")
  await draft.fill("Shorten this email")
  const levels = { Low: "low", Medium: "medium", High: "high", "Extra High": "xhigh", Max: "max", Ultra: "ultra" }
  for (const [label, effort] of Object.entries(levels)) {
    const slider = await openThinking(page)
    await page.getByRole("button", { name: label, exact: true }).click()
    await expect(slider).toHaveAttribute("aria-valuetext", label)
    await slider.press("Enter")
    await draft.press("Enter")
    await expect(page.locator(".thinking-status")).toContainText("Thinking · " + label)
    await expect(page.locator(".thinking-status")).toContainText("GPT-6.3 Astra")
    const sent = await page.evaluate(() => window.testHost.requests.at(-1))
    expect(sent).toEqual({ prompt: "Shorten this email", language: "english", model: "gpt-6.3-astra", effort, target: "codex", research: true })
    await page.getByRole("button", { name: "Stop", exact: true }).click()
    await expect(page.locator(".thinking-status")).toBeHidden()
    await expect(draft).toBeEditable()
    await expect(draft).toHaveValue("Shorten this email")
    await expect(page.getByRole("alert")).toBeHidden()
  }
  expect(await page.evaluate(() => window.testHost.requests.length)).toBe(6)
})

test("dragging previews without saving until release", async ({ page }) => {
  await start(page)
  const slider = await openThinking(page)
  const thumb = (await slider.boundingBox())!
  const track = (await page.locator(".thinking-track").boundingBox())!
  await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width - 6, track.y + 8, { steps: 8 })
  await expect(slider).toHaveAttribute("aria-valuetext", "Ultra")
  expect(await page.evaluate(() => localStorage.getItem("effort"))).toBe("high")
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => localStorage.getItem("effort"))).toBe("ultra")
})

test("animation, elapsed time and retry use the current request", async ({ page }) => {
  await start(page)
  const draft = page.getByRole("textbox")
  await draft.fill("Picture of an iceberg")
  await draft.press("Enter")
  const status = page.locator(".thinking-status")
  await expect(status).toContainText("Thinking · High")
  await expect(draft).not.toBeEditable()
  const names = await page.locator(".composer").evaluate(node =>
    node.getAnimations({ subtree: true }).map(animation => (animation as CSSAnimation).animationName))
  expect(names).toEqual(expect.arrayContaining(["thinking-pulse", "thinking-sweep"]))
  await expect(page.locator(".elapsed")).toHaveText(/0:0[1-9]/)
  await page.evaluate(() => window.testHost.finish("Create an image of an iceberg."))
  await expect(draft).toHaveValue("Create an image of an iceberg.")
  await expect(status).toBeHidden()
  const slider = await openThinking(page)
  await slider.press("End")
  await slider.press("Enter")
  await page.getByRole("button", { name: "Improve again" }).click()
  await expect(status).toContainText("Thinking · Ultra")
  const sent = await page.evaluate(() => window.testHost.requests[1])
  expect(sent.prompt).toBe("Picture of an iceberg")
  expect(sent.effort).toBe("ultra")
  await page.keyboard.press("Escape")
  await expect(status).toBeHidden()
  await expect(draft).toHaveValue("Create an image of an iceberg.")
})

test("a failed request and reduced motion leave a clear status and recoverable draft", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await start(page)
  await page.evaluate(() => localStorage.setItem("effort", "not-a-level"))
  await page.reload()
  await expect(page.getByRole("button", { name: "Thinking, High" })).toBeVisible()
  const draft = page.getByRole("textbox")
  await draft.fill("Draw a tree")
  await draft.press("Enter")
  await expect(page.locator(".thinking-status")).toContainText("Thinking · High")
  expect(await page.locator(".thinking-status").evaluate(node =>
    node.getAnimations({ subtree: true }).some(a => a.effect?.getTiming().iterations === Infinity))).toBe(false)
  await page.evaluate(() => window.testHost.fail("effort"))
  await expect(page.getByRole("alert")).toContainText("thinking level")
  await expect(page.locator(".thinking-status")).toBeHidden()
  await expect(draft).toHaveValue("Draw a tree")
})

for (const engine of [
  { model: "GPT-6.3 Astra", id: "gpt-6.3-astra", cli: "Codex", other: "Claude" },
  { model: "Claude Sonnet 5.5", id: "claude-sonnet-5-5", cli: "Claude", other: "Codex" },
] as const) {
  test(engine.cli + " can optimize for either target and reuse the original on a target change", async ({ page }) => {
    await start(page)
    await expect(target(page, "Codex")).toBeChecked()
    if (engine.cli === "Claude") await selectModel(page, engine.model)
    await expect(target(page, "Codex")).toBeChecked()
    await target(page, engine.other).click()
    await expect(target(page, engine.other)).toBeChecked()
    await expect(modelPicker(page)).toHaveAccessibleName("Model, " + engine.model)
    await expect(page.getByText(engine.cli + " CLI", { exact: true })).toBeVisible()

    const prompt = "Fix the bug and check the result"
    const draft = page.getByRole("textbox")
    await draft.fill(prompt)
    await draft.press("Enter")
    await expect(page.locator(".thinking-status")).toContainText(engine.model)
    await expect(target(page, "Codex")).toBeDisabled()
    await expect(target(page, "Claude")).toBeDisabled()
    const request = { prompt, model: engine.id, effort: "high", language: "english", research: true }
    expect(await page.evaluate(() => window.testHost.requests)).toEqual([
      { ...request, target: engine.other.toLowerCase() },
    ])

    const firstResult = "Fix the issue and verify the outcome."
    await page.evaluate(text => window.testHost.finish(text), firstResult)
    await expect(draft).toHaveValue(firstResult)
    await expect(target(page, engine.other)).toBeChecked()
    await target(page, engine.cli).click()
    await expect(draft).toHaveValue(firstResult)
    await page.getByRole("button", { name: "Improve for " + engine.cli, exact: true }).click()
    await expect(page.locator(".thinking-status")).toContainText(engine.model)
    expect(await page.evaluate(() => window.testHost.requests)).toEqual([
      { ...request, target: engine.other.toLowerCase() },
      { ...request, target: engine.cli.toLowerCase() },
    ])
    await page.evaluate(() => window.testHost.finish("Investigate the bug and verify the fix."))
    await expect(draft).toHaveValue("Investigate the bug and verify the fix.")
    await expect(target(page, engine.cli)).toBeChecked()
    await expect(page.getByRole("button", { name: "Improve again" })).toBeVisible()
  })
}

test("the model, optimization target and provider-specific efforts survive reloads independently", async ({ page }) => {
  await start(page)
  const slider = await openThinking(page)
  await slider.press("End")
  await expect(slider).toHaveAttribute("aria-valuetext", "Ultra")
  await slider.press("Enter")
  await selectModel(page, "Claude Sonnet 5.5")
  await openThinking(page)
  await expect(slider).toHaveAttribute("aria-valuetext", "High")
  await expect(page.getByRole("button", { name: "Ultra", exact: true })).toHaveCount(0)
  await slider.press("End")
  await expect(slider).toHaveAttribute("aria-valuetext", "Max")
  await slider.press("Enter")
  await target(page, "Claude").click()
  await selectModel(page, "GPT-6.3 Astra")
  await page.reload()
  await expect(modelPicker(page)).toHaveAccessibleName("Model, GPT-6.3 Astra")
  await expect(target(page, "Claude")).toBeChecked()
  await expect(page.getByRole("button", { name: "Thinking, Ultra" })).toBeVisible()
  await selectModel(page, "Claude Sonnet 5.5")
  await target(page, "Codex").click()
  await page.reload()
  await expect(modelPicker(page)).toHaveAccessibleName("Model, Claude Sonnet 5.5")
  await expect(target(page, "Codex")).toBeChecked()
  await expect(page.getByRole("button", { name: "Thinking, Max" })).toBeVisible()
  await page.getByRole("textbox").fill("Analyze the error message")
  await page.getByRole("textbox").press("Enter")
  await expect(page.locator(".thinking-status")).toContainText("Thinking · Max")
  expect(await page.evaluate(() => window.testHost.requests[0])).toMatchObject({
    model: "claude-sonnet-5-5", target: "codex", effort: "max",
  })
})

test("Opus and Sonnet 5.6 start at Extra High and keep their level apart from the other models", async ({ page }) => {
  await start(page)
  const draft = page.getByRole("textbox")
  await draft.fill("Plan the migration")
  const level = (name: string) => page.getByRole("button", { name: "Thinking, " + name, exact: true })
  for (const [label, id] of [
    ["Claude Opus 5.6", "claude-opus-5-6"],
    ["Claude Sonnet 5.6", "claude-sonnet-5-6"],
  ]) {
    await selectModel(page, label)
    await expect(level("Extra High")).toBeVisible()
    await draft.press("Enter")
    await expect(page.locator(".thinking-status")).toContainText("Thinking · Extra High")
    expect(await page.evaluate(() => window.testHost.requests.at(-1))).toMatchObject({ model: id, effort: "xhigh" })
    await page.keyboard.press("Escape")
    await expect(draft).toBeEditable()
  }
  const slider = await openThinking(page)
  await expect(page.getByLabel("Reset to Extra High")).toBeDisabled()
  await slider.press("Home")
  await slider.press("Enter")
  await selectModel(page, "Claude Opus 5.5")
  await expect(level("High")).toBeVisible()
  await selectModel(page, "GPT-6.3 Astra")
  await expect(level("High")).toBeVisible()
  await selectModel(page, "Claude Opus 5.6")
  await page.reload()
  await expect(level("Low")).toBeVisible()
  await openThinking(page)
  await page.getByLabel("Reset to Extra High").click()
  await expect(slider).toHaveAttribute("aria-valuetext", "Extra High")
})

for (const width of [720, 390]) {
  test("Reframe notes explain the terms and stay out of the clipboard at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 296 })
    await start(page)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async (text: string) => { document.body.dataset.clip = text },
      } })
    })
    const draft = page.getByRole("textbox")
    await draft.fill("the jump feels bad")
    await draft.press("Enter")
    await expect(page.locator(".thinking-status")).toBeVisible()
    const result = "Make the jump forgiving."
    await page.evaluate(text => window.testHost.finish(text, "used", ["https://example.org"], {
      goal: "The jump should feel fair and direct.",
      terms: Array.from({ length: 8 }, (_, i) => ({ name: "term " + i, meaning: "A plain explanation. ".repeat(5) })),
      also: ["Input lag, if menus feel slow too."],
      missing: ["Whether a controller is supported."],
    }), result)
    await expect(draft).toHaveValue(result)
    const info = page.getByRole("button", { name: "What Reframe understood" })
    await expect(info).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole("button", { name: "Hide", exact: true })).toBeInViewport({ ratio: 1 })
    await info.click()
    const panel = page.locator("[data-reframe-popover]")
    await expect(panel).toContainText("The jump should feel fair and direct.")
    await expect(panel.locator("dt")).toHaveCount(8)
    await expect(panel).toBeInViewport({ ratio: 1 })
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const last = panel.getByText("Whether a controller is supported.")
    await last.scrollIntoViewIfNeeded()
    await expect(last).toBeInViewport({ ratio: 1 })
    await page.keyboard.press("Escape")
    await expect(panel).toBeHidden()
    expect(await page.evaluate(() => window.testHost.hidden)).toBe(0)
    await page.getByRole("button", { name: "Copy", exact: true }).click()
    await expect(page.locator("body")).toHaveAttribute("data-clip", result)
    await page.getByRole("button", { name: "Original", exact: true }).click()
    await expect(info).toBeHidden()
  })
}

test("Claude auth failure preserves the draft and never silently switches to Codex", async ({ page }) => {
  await start(page)
  await selectModel(page, "Claude Opus 5.5")
  const draft = page.getByRole("textbox")
  await draft.fill("Check my layout")
  await draft.press("Enter")
  await expect(page.locator(".thinking-status").getByText("Claude Opus 5.5", { exact: true })).toBeVisible()
  await page.evaluate(() => window.testHost.fail("auth"))
  await expect(page.getByRole("alert")).toContainText("claude auth login")
  await expect(page.getByRole("alert")).not.toContainText("codex login")
  await expect(draft).toHaveValue("Check my layout")
  await expect(modelPicker(page)).toHaveAccessibleName("Model, Claude Opus 5.5")
  expect(await page.evaluate(() => window.testHost.requests.map(r => r.model))).toEqual(["claude-opus-5-5"])
  await selectModel(page, "GPT-6.2 Sol")
  await expect(page.getByRole("alert")).toBeHidden()
  await draft.press("Enter")
  await expect(page.locator(".thinking-status")).toContainText("GPT-6.2 Sol")
  await page.evaluate(() => window.testHost.fail("auth"))
  await expect(page.getByRole("alert")).toContainText("codex login")
  expect(await page.evaluate(() => window.testHost.requests[1].model)).toBe("gpt-6.2-sol")
})

test("optimizing for Claude via Codex does not require the Claude CLI", async ({ page }) => {
  await start(page, { claudeAvailable: false })
  await target(page, "Claude").click()
  await expect(page.getByRole("alert")).toBeHidden()
  await page.getByRole("textbox").fill("Suggest a solution")
  await page.getByRole("textbox").press("Enter")
  await expect(page.locator(".thinking-status")).toContainText("GPT-6.3 Astra")
  expect(await page.evaluate(() => window.testHost.requests[0])).toMatchObject({
    model: "gpt-6.3-astra", target: "claude",
  })
})

test("Claude CLI can optimize for Codex on a machine without Codex", async ({ page }) => {
  await start(page, { codexAvailable: false })
  await selectModel(page, "Claude Sonnet 5.5")
  await expect(page.getByText("Claude CLI", { exact: true })).toBeVisible()
  await expect(page.getByRole("alert")).toBeHidden()
  await expect(target(page, "Codex")).toBeChecked()
  await page.getByRole("textbox").fill("Check the sign-in")
  await page.getByRole("textbox").press("Enter")
  await expect(page.locator(".thinking-status").getByText("Claude Sonnet 5.5", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.testHost.requests[0])).toMatchObject({
    model: "claude-sonnet-5-5", target: "codex",
  })
})

test("the keyboard can switch CLI columns, select a target and return to the prompt", async ({ page }) => {
  await start(page)
  await modelPicker(page).press("ArrowDown")
  const item = (name: string) => page.getByRole("menuitemradio", { name, exact: true })
  await expect(item("GPT-6.3 Astra")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(item("Claude Fable 5.2")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(item("Claude Opus 5.6")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(item("Claude Sonnet 5.6")).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(item("CLI default")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  await expect(modelPicker(page)).toHaveAccessibleName("Model, Claude Sonnet 5.6")
  await expect(page.getByRole("textbox")).toBeFocused()
  await target(page, "Codex").press("ArrowRight")
  await expect(target(page, "Claude")).toBeChecked()
  await target(page, "Codex").click()
  await expect(page.getByRole("textbox")).toBeFocused()
  expect(await page.evaluate(() => window.testHost.requests)).toEqual([])
})

test("a failed retry keeps the previous text and only sends the original to the chosen CLI", async ({ page }) => {
  await start(page)
  const editor = page.getByRole("textbox")
  await editor.fill("Check the accessibility")
  await editor.press("Enter")
  await page.evaluate(() => window.testHost.finish("Review the accessibility."))
  await expect(editor).toHaveValue("Review the accessibility.")
  await editor.fill("Review the accessibility of the homepage.")
  await selectModel(page, "Claude Sonnet 5.5")
  await target(page, "Claude").click()
  await page.getByRole("button", { name: "Improve for Claude" }).click()
  await expect(page.locator(".thinking-status").getByText("Claude Sonnet 5.5", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.testHost.requests.at(-1))).toMatchObject({
    prompt: "Check the accessibility", target: "claude", model: "claude-sonnet-5-5",
  })
  await page.evaluate(() => window.testHost.fail("limit"))
  await expect(page.getByRole("alert")).toContainText("Claude CLI")
  await expect(editor).toHaveValue("Review the accessibility of the homepage.")
  await page.getByRole("button", { name: "Original", exact: true }).click()
  await expect(editor).toHaveValue("Check the accessibility")
  expect(await page.evaluate(() => window.testHost.requests.length)).toBe(2)
})

for (const [legacy, id, label] of [
  ["claude-fable", "claude-fable-5-2", "Claude Fable 5.2"],
  ["claude-opus", "claude-opus-5-5", "Claude Opus 5.5"],
  ["claude-sonnet", "claude-sonnet-5-5", "Claude Sonnet 5.5"],
]) {
  test("migrates " + legacy + " to its pinned version without a model request", async ({ page }) => {
    await start(page)
    await page.evaluate(value => localStorage.setItem("model", value), legacy)
    await page.reload()
    await expect(modelPicker(page)).toHaveAccessibleName("Model, " + label)
    await expect.poll(() => page.evaluate(() => localStorage.getItem("model"))).toBe(id)
    await modelPicker(page).click()
    await expect(page.getByRole("menuitemradio", { name: label, exact: true })).toBeChecked()
    expect(await page.evaluate(() => window.testHost.requests)).toEqual([])
  })
}

test("Fable retains its selection without a Credits badge, cost warning or automatic request", async ({ page }) => {
  await start(page)
  await page.getByRole("textbox").fill("Review the draft")
  const fable = page.getByRole("menuitemradio", { name: "Claude Fable 5.2", exact: true })
  const notice = page.getByText(/paid credit/i)
  await modelPicker(page).click()
  await expect(fable).toBeVisible()
  // The old Credits badge was aria-hidden, so check the DOM text as well.
  await expect(fable).toHaveText("Claude Fable 5.2")
  await fable.click()
  await expect(modelPicker(page)).toHaveAccessibleName("Model, Claude Fable 5.2")
  await expect(notice).toHaveCount(0)
  expect(await page.evaluate(() => window.testHost.requests)).toEqual([])

  await page.reload()
  await expect(modelPicker(page)).toHaveAccessibleName("Model, Claude Fable 5.2")
  await expect(notice).toHaveCount(0)
  await modelPicker(page).click()
  await expect(fable).toBeChecked()
  await expect(fable).toHaveText("Claude Fable 5.2")
  expect(await page.evaluate(() => window.testHost.requests)).toEqual([])
})

test("the remaining model choices forward their own CLI identifiers", async ({ page }) => {
  await start(page)
  const draft = page.getByRole("textbox")
  await draft.fill("Write a short test")
  for (const [label, id] of [
    ["Claude Fable 5.2", "claude-fable-5-2"],
    ["Claude Opus 5.6", "claude-opus-5-6"],
    ["Claude Sonnet 5.6", "claude-sonnet-5-6"],
    ["CLI default", "default"],
  ]) {
    await selectModel(page, label)
    await draft.press("Enter")
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible()
    await expect(page.locator(".thinking-status").getByText(label, { exact: true })).toBeVisible()
    expect(await page.evaluate(() => window.testHost.requests.at(-1))).toMatchObject({
      model: id, target: "codex",
    })
    await page.keyboard.press("Escape")
    await expect(draft).toBeEditable()
    await expect(page.getByRole("alert")).toBeHidden()
  }
})

for (const width of [720, 390]) {
  test("both model groups fit the native window at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 296 })
    await start(page)
    await modelPicker(page).click()
    await expect(page.getByRole("menuitemradio")).toHaveCount(8)
    await expect(page.getByRole("menuitemradio", { name: "GPT-6.3 Astra" })).toBeChecked()
    for (const label of [
      "GPT-6.3 Astra", "GPT-6.2 Sol", "CLI default",
      "Claude Fable 5.2", "Claude Opus 5.6", "Claude Sonnet 5.6", "Claude Opus 5.5", "Claude Sonnet 5.5",
    ]) {
      await expect(page.getByRole("menuitemradio", { name: label, exact: true })).toBeInViewport({ ratio: 1 })
    }
    await page.keyboard.press("Escape")
    await expect(page.getByRole("menuitemradio")).toHaveCount(0)
    expect(await page.evaluate(() => window.testHost.hidden)).toBe(0)
  })

  test("the targets fit the footer at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 296 })
    await start(page)
    const labels = page.locator(".target-options label")
    await expect(labels).toHaveText(["Codex", "Claude"])
    await expect(page.getByRole("button", { name: /reframe/i })).toHaveCount(0)
    for (const label of await labels.all()) await expect(label).toBeInViewport({ ratio: 1 })
    expect(await page.locator("footer").evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    const cli = (await page.locator(".cli").boundingBox())!
    const picker = (await page.locator(".target-picker").boundingBox())!
    const separate = cli.x + cli.width <= picker.x || cli.y + cli.height <= picker.y
    expect(separate).toBe(true)
  })

  test("dialog and labels fit the window at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 296 })
    await start(page)
    await openThinking(page)
    const panel = page.getByRole("dialog", { name: "Thinking" })
    await expect(panel).toBeInViewport({ ratio: 1 })
    expect(await panel.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1)
    expect(await panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    for (const name of ["Low", "Medium", "High", "Extra High", "Max", "Ultra"]) {
      await page.getByRole("button", { name, exact: true }).click()
      await expect(panel).toBeInViewport({ ratio: 1 })
      expect(await panel.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1)
    }
  })
}
