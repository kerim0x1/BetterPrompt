/* Adapted from BetterC0de. See licenses/. */
export type LevelListener = (level: number) => void

/** Match the speech range of the original meter, with a quiet floor for room noise. */
export function microphoneLevel(chunk: Float32Array): number {
  if (chunk.length === 0) return 0
  let sum = 0
  for (const value of chunk) sum += value * value
  const rms = Math.sqrt(sum / chunk.length)
  return Math.min(1, Math.sqrt(Math.max(0, rms - 0.003) * 6))
}

/** Observe the recorder's stream without owning its tracks or routing audio to speakers. */
export function watchMicrophoneLevel(stream: MediaStream, emitter: LevelListener): () => void {
  let context: AudioContext | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  const stop = () => {
    clearInterval(timer)
    source?.disconnect()
    void context?.close().catch(() => {})
    source = undefined
    context = undefined
  }
  try {
    context = new AudioContext()
    source = context.createMediaStreamSource(stream)
    const analyser = context.createAnalyser()
    analyser.fftSize = 2048
    source.connect(analyser)
    const samples = new Float32Array(analyser.fftSize)
    timer = setInterval(() => {
      if (document.visibilityState === "hidden") return
      analyser.getFloatTimeDomainData(samples)
      emitter(microphoneLevel(samples))
    }, 80)
  } catch {
    // Recording can still work when Web Audio is unavailable.
    stop()
  }
  return stop
}
