import { expect, test, type Page } from "@playwright/test"

type Session = { id: string; language: string }
type Kind = "ready" | "interim" | "final" | "done" | "error"
type Options = { deepgram?: "missing" | "personal" | "saved"; mic?: "pending" | "denied" }

declare global {
  interface Window {
    voice: {
      sessions: Session[]
      chunks: number[]
      sent: number[]
      finished: { id: string; sent: number[] }[]
      cancelled: string[]
      prompts: string[]
      tracks: MediaStreamTrack[]
      recorderStopped: boolean
      hidden: number
      key: string
      release: () => void
      emit: (event: string, payload?: unknown) => void
    }
  }
}

async function open(page: Page, options: Options = {}) {
  const external = (url: URL) => !["127.0.0.1", "localhost"].includes(url.hostname)
  await page.route(external, route => route.abort())
  await page.routeWebSocket(external, socket => socket.close())
  await page.addInitScript(({ deepgram = "personal", mic }) => {
    const callbacks: ((event: { payload: unknown }) => void)[] = []
    const listeners = new Map<string, number>()
    const host: Window["voice"] = window.voice = {
      sessions: [], chunks: [], sent: [], finished: [], cancelled: [], prompts: [], tracks: [],
      recorderStopped: false, hidden: 0, key: "", release: () => {},
      emit: (event, payload) => callbacks[listeners.get(event) ?? -1]?.({ payload }),
    }

    // Keep Chromium's recorder and encoder. The oscillator never connects to the speakers.
    navigator.mediaDevices.getUserMedia = async () => {
      if (mic === "denied") throw new DOMException("Permission denied", "NotAllowedError")
      const context = new AudioContext()
      const source = context.createOscillator()
      const output = context.createMediaStreamDestination()
      source.connect(output)
      source.start()
      await context.resume()
      host.tracks.push(...output.stream.getTracks())
      if (mic === "pending") await new Promise<void>(resolve => { host.release = resolve })
      return output.stream
    }
    const start = MediaRecorder.prototype.start
    MediaRecorder.prototype.start = function (this: MediaRecorder, timeslice?: number) {
      this.addEventListener("dataavailable", ({ data }) => {
        if (data.size) host.chunks.push(data.size)
      })
      this.addEventListener("stop", () => { host.recorderStopped = true })
      start.call(this, timeslice)
    }

    type Args = Session & { event: string; handler: number; key: string; prompt: string }
    Object.assign(window, {
      isTauri: true,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: (event: string) => listeners.delete(event) },
      __TAURI_INTERNALS__: {
        transformCallback: (fn: typeof callbacks[number]) => callbacks.push(fn) - 1,
        invoke: async (name: string, args: Args) => {
          switch (name) {
            case "plugin:event|listen": listeners.set(args.event, args.handler); return args.handler
            case "plugin:event|unlisten":
            case "resize_palette": return
            case "status": return {
              shortcut: "Ctrl+O", registered: true, codexAvailable: true, claudeAvailable: true,
              autostart: false, deepgram: host.key ? "saved" : deepgram,
            }
            case "set_deepgram_key": host.key = args.key; return
            case "hide_palette": host.hidden++; return
            case "dictation_begin": host.sessions.push(args); return
            case "dictation_audio":
              if (!(args instanceof Uint8Array || args instanceof ArrayBuffer)) throw Error("Expected binary audio")
              host.sent.push(args.byteLength)
              return
            case "dictation_finish": host.finished.push({ id: args.id, sent: [...host.sent] }); return
            case "dictation_cancel": host.cancelled.push(args.id); return
            case "enhance": host.prompts.push(args.prompt); return { text: "Improved prompt", research: "unconfirmed", sources: [] }
            default: throw Error("Unexpected desktop command " + name)
          }
        },
      },
    })
  }, options)
  await page.goto("/")
  const draft = page.getByRole("textbox", { name: "Dein Prompt" })
  await expect(draft).toBeFocused()
  await expect(page.getByRole("button", { name: "Tastenkürzel anpassen" })).toBeVisible()
  return draft
}

const mic = (page: Page) => page.getByRole("button", { name: "Diktieren" })
const signal = (page: Page, id: string, kind: Kind, text = "") =>
  page.evaluate(payload => window.voice.emit("dictation-event", payload), { id, kind, text })

async function record(page: Page, keyboard = false) {
  const count = await page.evaluate(() => window.voice.sessions.length)
  if (keyboard) await page.keyboard.press("Control+m")
  else await mic(page).click()
  await expect(page.locator('[data-dictation-controls="connecting"]')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.voice.sessions.length)).toBe(count + 1)
  const session = await page.evaluate(() => window.voice.sessions.at(-1)!)
  expect(session).toEqual({ id: expect.stringMatching(/.+/), language: expect.stringMatching(/^(de|en|multi)$/) })
  await signal(page, session.id, "ready")
  await expect(page.locator('[data-dictation-controls="recording"]')).toBeVisible()
  return session.id
}

async function stopped(page: Page) {
  await expect.poll(() => page.evaluate(() => window.voice.tracks.map(t => t.readyState))).toEqual(["ended"])
}

test("Enter flushes binary audio and accepts the transcript before a separate Enter submits", async ({ page }) => {
  const draft = await open(page)
  await draft.fill("Erstelle")
  const id = await record(page)
  await expect(page.locator("[data-dictation-controls] i")).toHaveCount(16)
  await expect(page.getByRole("meter")).toHaveAttribute("aria-valuenow", /^[1-9]/)
  await expect(page.getByRole("button", { name: "Verbessern", exact: true })).toBeHidden()
  await expect(page.getByRole("button", { name: "Diktat abbrechen" })).toBeVisible()
  await signal(page, id, "interim", "ein")
  await expect(draft).toHaveValue("Erstelle ein")
  await signal(page, id, "final", "eine")
  await signal(page, id, "interim", "Skiz")
  await expect(draft).toHaveValue("Erstelle eine Skiz")
  await expect.poll(() => page.evaluate(() => window.voice.sent.length)).toBeGreaterThan(0)
  await page.keyboard.press("Enter")
  await expect(page.locator('[data-dictation-controls="finishing"]')).toBeVisible()
  await stopped(page)
  await expect.poll(() => page.evaluate(() => window.voice.recorderStopped && window.voice.finished.length)).toBe(1)
  const { chunks, finished } = await page.evaluate(() => ({
    chunks: window.voice.chunks, finished: window.voice.finished,
  }))
  expect(finished).toEqual([{ id, sent: chunks }])
  await signal(page, id, "final", "Skizze.")
  await signal(page, id, "done")
  await expect(draft).toHaveValue("Erstelle eine Skizze.")
  await expect(mic(page)).toBeVisible()
  expect(await page.evaluate(() => window.voice.prompts)).toEqual([])
  await draft.press("Enter")
  await expect(page.getByLabel("Verbesserter Prompt")).toHaveValue("Improved prompt")
  expect(await page.evaluate(() => window.voice.prompts)).toEqual(["Erstelle eine Skizze."])
  await expect(mic(page)).toBeHidden()
})

test("Ctrl+M replaces just the selection and ignores stale events", async ({ page }) => {
  const draft = await open(page, { deepgram: "saved" })
  await draft.fill("Zeige rot an")
  await draft.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 9))
  const id = await record(page, true)
  await signal(page, id, "interim", "blau")
  await expect(draft).toHaveValue("Zeige blau an")
  await signal(page, "old-session", "final", "falsch")
  await signal(page, "old-session", "done")
  await page.keyboard.press("Control+m")
  await expect.poll(() => page.evaluate(() => window.voice.finished.map(f => f.id))).toEqual([id])
  await signal(page, id, "final", "grün")
  await signal(page, id, "done")
  await expect(draft).toHaveValue("Zeige grün an")
  await stopped(page)
})

for (const action of ["Escape", "palette-hide", "typing"] as const) {
  test(action + " cancels dictation and discards late results", async ({ page }) => {
    const draft = await open(page)
    await draft.fill("Entwurf")
    const id = await record(page)
    await signal(page, id, "interim", "vorläufig")
    await expect(draft).toHaveValue("Entwurf vorläufig")
    if (action === "Escape") await page.keyboard.press("Escape")
    else if (action === "palette-hide") await page.evaluate(() => window.voice.emit("palette-hide"))
    else await draft.fill("Manuelle Änderung")
    await stopped(page)
    await expect.poll(() => page.evaluate(() => window.voice.cancelled)).toEqual([id])
    await signal(page, id, "final", "verspätet")
    await signal(page, id, "done")
    await expect(mic(page)).toBeVisible()
    await expect(draft).toHaveValue(action === "typing" ? "Manuelle Änderung" : "Entwurf")
    expect(await page.evaluate(() => window.voice.hidden)).toBe(0)
    expect(await page.evaluate(() => window.voice.finished)).toEqual([])
  })
}

test("cancelling while permission is pending stops a late stream", async ({ page }) => {
  await open(page, { mic: "pending" })
  await mic(page).click()
  await expect.poll(() => page.evaluate(() => window.voice.tracks.length)).toBe(1)
  await page.getByRole("button", { name: "Diktat abbrechen" }).click()
  await page.evaluate(() => window.voice.release())
  await stopped(page)
  await expect(mic(page)).toBeEnabled()
  expect(await page.evaluate(() => window.voice.sessions)).toEqual([])
})

test("denied microphone access leaves the draft editable", async ({ page }) => {
  const draft = await open(page, { mic: "denied" })
  await draft.fill("Weiterarbeiten")
  await mic(page).click()
  await expect(page.getByRole("alert")).toContainText(/Mikrofon/i)
  await expect(draft).toHaveValue("Weiterarbeiten")
  await expect(draft).toBeEditable()
  expect(await page.evaluate(() => window.voice.sessions)).toEqual([])
})

for (const reason of ["no speech", "connection error"]) {
  test(reason + " shows a recoverable warning", async ({ page }) => {
    const draft = await open(page)
    await draft.fill("Weiterarbeiten")
    const id = await record(page)
    if (reason === "no speech") {
      await page.getByRole("button", { name: "Diktat übernehmen" }).click()
      await expect.poll(() => page.evaluate(() => window.voice.finished.map(f => f.id))).toEqual([id])
      await signal(page, id, "done")
    } else await signal(page, id, "error", "voiceNetwork")
    await stopped(page)
    await expect(page.getByRole("alert")).toBeVisible()
    await expect(draft).toHaveValue("Weiterarbeiten")
    await expect(mic(page)).toBeEnabled()
  })
}

test("a missing key opens settings before capture and only the desktop receives the key", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 720 })
  await open(page, { deepgram: "missing" })
  await mic(page).click()
  const field = page.getByLabel("Deepgram-API-Schlüssel", { exact: true })
  await expect(field).toHaveAttribute("type", "password")
  expect(await page.evaluate(() => window.voice.tracks.length)).toBe(0)
  await page.getByRole("button", { name: /^Diktiersprache,/ }).click()
  await page.getByRole("menuitemradio", { name: "Englisch" }).click()
  const key = "test".repeat(10)
  await field.fill(key)
  await page.getByRole("button", { name: "Speichern" }).click()
  await expect.poll(() => page.evaluate(() => window.voice.key)).toBe(key)
  await expect(field).toBeHidden()
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(key)
  await page.getByRole("button", { name: "Zurück", exact: true }).click()
  await record(page)
  expect(await page.evaluate(() => window.voice.sessions[0].language)).toBe("en")
  await page.keyboard.press("Escape")
  await stopped(page)
})

test("replacing or removing the private default never displays the existing secret", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 620 })
  await open(page)
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click()
  const override = page.getByRole("button", { name: "Eigenen verwenden" })
  const input = page.getByLabel("Deepgram-API-Schlüssel", { exact: true })
  await override.click()
  await expect(input).toHaveValue("")
  const secret = "sample-key-".repeat(4)
  await input.fill(secret)
  await input.press("Enter")
  await page.getByRole("button", { name: "Ändern", exact: true }).click()
  await expect(input).toHaveValue("")
  await input.press("Escape")
  await page.getByRole("button", { name: "Deepgram-API-Schlüssel entfernen" }).click()
  expect(await page.evaluate(() => window.voice.key)).toBe(secret)
  await page.getByRole("button", { name: "Entfernen", exact: true }).click()
  await expect(override).toBeVisible()
  expect(await page.evaluate(() => window.voice.key)).toBe("")
})

test("cancel during finalization restores text and selection even after the last result", async ({ page }) => {
  const draft = await open(page)
  await draft.fill("Mein Entwurf")
  await draft.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 12))
  const id = await record(page)
  await signal(page, id, "final", "Text")
  await expect(draft).toHaveValue("Mein Text")
  await draft.press("Enter")
  await expect(page.locator('[data-dictation-controls="finishing"]')).toBeVisible()
  await page.keyboard.press("Escape")
  await stopped(page)
  await signal(page, id, "done")
  await expect(draft).toHaveValue("Mein Entwurf")
  expect(await draft.evaluate((el: HTMLTextAreaElement) =>
    el.value.slice(el.selectionStart, el.selectionEnd))).toBe("Entwurf")
})

test("reduced motion keeps the bars still while settings close the microphone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page)
  const id = await record(page)
  const meter = page.getByRole("meter")
  await expect(meter).toHaveAttribute("aria-valuenow", /^[1-9]/)
  await expect(meter.locator("i").last()).toHaveCSS("transform", "matrix(1, 0, 0, 0.2, 0, 0)")
  await page.getByRole("button", { name: "Einstellungen", exact: true }).click()
  await stopped(page)
  expect(await page.evaluate(() => window.voice.cancelled)).toEqual([id])
})
