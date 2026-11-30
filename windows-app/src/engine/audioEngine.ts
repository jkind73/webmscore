import type { Positions } from 'webmscore/schemas'

export interface StemData {
  left: Float32Array
  right: Float32Array
  sampleRate: number
  duration: number
}

/**
 * Pitch-preserving WSOLA (Waveform Similarity Overlap-Add) time-stretcher.
 * Allows smooth tempo scaling (0.4x - 2.0x) without changing musical pitch!
 */
export function timeStretchStereoWSOLA(
  left: Float32Array,
  right: Float32Array,
  tempo: number,
  sampleRate = 44100,
): { left: Float32Array; right: Float32Array } {
  if (Math.abs(tempo - 1.0) < 0.01 || left.length < 4096) {
    return { left, right }
  }

  const clampedTempo = Math.max(0.35, Math.min(2.2, tempo))
  const windowSize = 2048 // ~46 ms at 44.1kHz
  const halfWin = windowSize >> 1 // 1024 overlap
  const seekWindow = 512
  const outLength = Math.max(windowSize, Math.floor(left.length / clampedTempo))

  const outL = new Float32Array(outLength)
  const outR = new Float32Array(outLength)

  // Hann window for overlap-add
  const hann = new Float32Array(windowSize)
  for (let i = 0; i < windowSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (windowSize - 1)))
  }

  // Copy initial half-window
  const initLen = Math.min(halfWin, left.length, outLength)
  for (let i = 0; i < initLen; i++) {
    outL[i] = left[i]
    outR[i] = right[i]
  }

  let outPos = 0
  let prevInPos = 0

  while (outPos + windowSize < outLength) {
    const nominalInPos = Math.round((outPos + halfWin) * clampedTempo)
    if (nominalInPos + windowSize >= left.length) break

    // Natural continuation reference from previous frame
    const naturalStart = Math.min(left.length - windowSize, prevInPos + halfWin)
    let bestOffset = 0
    let bestCorr = -Infinity

    // Coarse-then-fine cross-correlation search to align waveform phase
    const minOff = Math.max(-seekWindow, -nominalInPos)
    const maxOff = Math.min(seekWindow, left.length - windowSize - nominalInPos)

    for (let off = minOff; off <= maxOff; off += 4) {
      let corr = 0
      const candStart = nominalInPos + off
      for (let i = 0; i < halfWin; i += 8) {
        corr += left[naturalStart + i] * left[candStart + i]
      }
      if (corr > bestCorr) {
        bestCorr = corr
        bestOffset = off
      }
    }

    const chosenIn = nominalInPos + bestOffset
    const nextOut = outPos + halfWin

    for (let i = 0; i < halfWin; i++) {
      const fadeOut = 1 - i / halfWin
      const fadeIn = i / halfWin
      const oIdx = nextOut + i
      if (oIdx < outLength && chosenIn + i < left.length) {
        // Crossfade overlapping half-window
        outL[oIdx] = outL[oIdx] * fadeOut + left[chosenIn + i] * fadeIn
        outR[oIdx] = outR[oIdx] * fadeOut + right[chosenIn + i] * fadeIn
      }
    }
    for (let i = halfWin; i < windowSize; i++) {
      const oIdx = nextOut + i
      if (oIdx < outLength && chosenIn + i < left.length) {
        outL[oIdx] = left[chosenIn + i]
        outR[oIdx] = right[chosenIn + i]
      }
    }

    outPos = nextOut
    prevInPos = chosenIn
  }

  return { left: outL, right: outR }
}

export class ScoreAudioEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private metronomeGain: GainNode | null = null
  private activeSources: AudioBufferSourceNode[] = []
  private stemGains: GainNode[] = []

  private rawMix: StemData | null = null
  private rawStems: StemData[] = []

  private isPlayingState = false
  private tempo = 1.0
  private scoreOffsetSec = 0
  private ctxStartTime = 0
  private durationSec = 0

  private loopEnabled = false
  private loopStartSec = 0
  private loopEndSec = 0

  private metronomeEnabled = false
  private metronomeVolume = 0.5
  private measurePositions: Positions | null = null
  private beatsPerMeasure = 4
  private scheduledMetroUpTo = -1
  private metroTimer: number | null = null

  private partMuted: Record<number, boolean> = {}
  private partSolo: Record<number, boolean> = {}
  private partVolumes: Record<number, number> = {}

  private onTick?: (scoreTimeSec: number) => void
  private onEnded?: () => void
  private rafId: number | null = null

  constructor(callbacks?: { onTick?: (t: number) => void; onEnded?: () => void }) {
    this.onTick = callbacks?.onTick
    this.onEnded = callbacks?.onEnded
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ sampleRate: 44100 })
      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = 1.0
      this.masterGain.connect(this.ctx.destination)

      this.metronomeGain = this.ctx.createGain()
      this.metronomeGain.gain.value = this.metronomeEnabled ? this.metronomeVolume : 0
      this.metronomeGain.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  setMeasureTiming(measurePositions: Positions | null, timeSig: string) {
    this.measurePositions = measurePositions
    const num = parseInt((timeSig || '4/4').split('/')[0], 10)
    this.beatsPerMeasure = Number.isFinite(num) && num > 0 && num <= 12 ? num : 4
  }

  setMixBuffer(mix: StemData) {
    this.rawMix = mix
    this.rawStems = []
    this.durationSec = mix.duration
  }

  setPartStems(stems: StemData[]) {
    this.rawStems = stems
    if (stems.length > 0) {
      this.durationSec = Math.max(...stems.map((s) => s.duration))
    }
  }

  hasStems(): boolean {
    return this.rawStems.length > 0
  }

  hasAudio(): boolean {
    return Boolean(this.rawMix || this.rawStems.length > 0)
  }

  setMixerState(muted: Record<number, boolean>, solo: Record<number, boolean>, volumes: Record<number, number>) {
    this.partMuted = muted
    this.partSolo = solo
    this.partVolumes = volumes
    this.applyStemGains()
  }

  private applyStemGains() {
    if (!this.ctx || this.stemGains.length === 0) return
    const anySolo = Object.values(this.partSolo).some(Boolean)
    this.stemGains.forEach((g, idx) => {
      const muted = !!this.partMuted[idx]
      const solo = !!this.partSolo[idx]
      const vol = this.partVolumes[idx] ?? 1.0
      const active = anySolo ? solo && !muted : !muted
      g.gain.setTargetAtTime(active ? vol : 0, this.ctx!.currentTime, 0.015)
    })
  }

  setMetronome(enabled: boolean, volume: number) {
    this.metronomeEnabled = enabled
    this.metronomeVolume = volume
    if (this.metronomeGain && this.ctx) {
      this.metronomeGain.gain.setTargetAtTime(enabled ? volume : 0, this.ctx.currentTime, 0.01)
    }
  }

  setMasterVolume(volume: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, volume)), this.ctx.currentTime, 0.015)
    }
  }

  setLoop(enabled: boolean, startSec: number, endSec: number) {
    this.loopEnabled = enabled
    this.loopStartSec = Math.max(0, startSec)
    this.loopEndSec = Math.max(this.loopStartSec + 0.2, endSec)
  }

  setTempo(newTempo: number) {
    const clamped = Math.max(0.4, Math.min(2.0, newTempo))
    if (Math.abs(clamped - this.tempo) < 0.001) return
    const cur = this.getCurrentScoreTime()
    const wasPlaying = this.isPlayingState
    this.tempo = clamped
    if (wasPlaying) {
      this.stopSourcesOnly()
      void this.play(cur)
    }
  }

  getTempo(): number {
    return this.tempo
  }

  getDuration(): number {
    return this.durationSec
  }

  isPlaying(): boolean {
    return this.isPlayingState
  }

  getCurrentScoreTime(): number {
    if (!this.isPlayingState || !this.ctx) {
      return this.scoreOffsetSec
    }
    const elapsedReal = Math.max(0, this.ctx.currentTime - this.ctxStartTime)
    return Math.min(this.durationSec, this.scoreOffsetSec + elapsedReal * this.tempo)
  }

  private createBufferFromStem(stem: StemData): AudioBuffer {
    const ctx = this.ensureCtx()
    const stretched = timeStretchStereoWSOLA(stem.left, stem.right, this.tempo, stem.sampleRate)
    const buf = ctx.createBuffer(2, stretched.left.length, stem.sampleRate)
    buf.copyToChannel(stretched.left as Float32Array<ArrayBuffer>, 0)
    buf.copyToChannel(stretched.right as Float32Array<ArrayBuffer>, 1)
    return buf
  }

  async play(fromScoreSec?: number) {
    if (!this.hasAudio()) return
    const ctx = this.ensureCtx()
    this.stopSourcesOnly()

    const startScoreSec = Math.max(0, Math.min(this.durationSec - 0.05, fromScoreSec ?? this.scoreOffsetSec))
    this.scoreOffsetSec = startScoreSec
    this.ctxStartTime = ctx.currentTime
    const startStretchedSec = startScoreSec / this.tempo

    this.activeSources = []
    this.stemGains = []

    const stemsToPlay = this.rawStems.length > 0 ? this.rawStems : (this.rawMix ? [this.rawMix] : [])
    stemsToPlay.forEach((stem, idx) => {
      const buf = this.createBufferFromStem(stem)
      const src = ctx.createBufferSource()
      src.buffer = buf

      const gain = ctx.createGain()
      if (this.rawStems.length > 0) {
        const anySolo = Object.values(this.partSolo).some(Boolean)
        const muted = !!this.partMuted[idx]
        const solo = !!this.partSolo[idx]
        const vol = this.partVolumes[idx] ?? 1.0
        gain.gain.value = (anySolo ? solo && !muted : !muted) ? vol : 0
      } else {
        gain.gain.value = 1.0
      }

      src.connect(gain)
      gain.connect(this.masterGain!)
      src.start(0, Math.min(startStretchedSec, Math.max(0, buf.duration - 0.02)))

      if (idx === 0) {
        src.onended = () => {
          if (this.isPlayingState && this.getCurrentScoreTime() >= this.durationSec - 0.12) {
            if (this.loopEnabled) {
              void this.play(this.loopStartSec)
            } else {
              this.stop()
              this.onEnded?.()
            }
          }
        }
      }

      this.activeSources.push(src)
      this.stemGains.push(gain)
    })

    this.isPlayingState = true
    this.scheduledMetroUpTo = startScoreSec - 0.001
    this.startLoops()
  }

  pause() {
    if (!this.isPlayingState) return
    this.scoreOffsetSec = this.getCurrentScoreTime()
    this.stopSourcesOnly()
    this.isPlayingState = false
    this.stopLoops()
    this.onTick?.(this.scoreOffsetSec)
  }

  stop() {
    this.stopSourcesOnly()
    this.isPlayingState = false
    this.scoreOffsetSec = 0
    this.stopLoops()
    this.onTick?.(0)
  }

  seek(scoreSec: number) {
    const target = Math.max(0, Math.min(this.durationSec, scoreSec))
    this.scoreOffsetSec = target
    if (this.isPlayingState) {
      void this.play(target)
    } else {
      this.onTick?.(target)
    }
  }

  private stopSourcesOnly() {
    for (const s of this.activeSources) {
      try {
        s.onended = null
        s.stop()
        s.disconnect()
      } catch {
        // already stopped
      }
    }
    this.activeSources = []
    this.stemGains = []
  }

  private startLoops() {
    this.stopLoops()

    const tick = () => {
      if (!this.isPlayingState) return
      const cur = this.getCurrentScoreTime()
      if (this.loopEnabled && cur >= this.loopEndSec) {
        void this.play(this.loopStartSec)
        return
      }
      this.onTick?.(cur)
      this.rafId = requestAnimationFrame(tick)
    }
    this.rafId = requestAnimationFrame(tick)

    this.metroTimer = window.setInterval(() => {
      this.scheduleMetronomeClicks()
    }, 60)
    this.scheduleMetronomeClicks()
  }

  private stopLoops() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (this.metroTimer !== null) {
      clearInterval(this.metroTimer)
      this.metroTimer = null
    }
  }

  private scheduleMetronomeClicks() {
    if (!this.isPlayingState || !this.ctx || !this.metronomeGain || !this.metronomeEnabled) return
    const events = this.measurePositions?.events
    if (!events || events.length === 0) return

    const curScoreSec = this.getCurrentScoreTime()
    const lookaheadScoreSec = curScoreSec + 0.35 * this.tempo

    for (let i = 0; i < events.length; i++) {
      const mStartSec = events[i].position / 1000
      const mEndSec = i + 1 < events.length ? events[i + 1].position / 1000 : this.durationSec
      const mDur = Math.max(0.2, mEndSec - mStartSec)
      if (mStartSec > lookaheadScoreSec) break
      if (mEndSec < curScoreSec) continue

      const beatDur = mDur / this.beatsPerMeasure
      for (let b = 0; b < this.beatsPerMeasure; b++) {
        const beatScoreSec = mStartSec + b * beatDur
        if (beatScoreSec > this.scheduledMetroUpTo && beatScoreSec <= lookaheadScoreSec) {
          const deltaRealSec = (beatScoreSec - curScoreSec) / this.tempo
          if (deltaRealSec >= 0) {
            this.triggerClick(this.ctx.currentTime + deltaRealSec, b === 0)
            this.scheduledMetroUpTo = beatScoreSec
          }
        }
      }
    }
  }

  private triggerClick(when: number, isAccent: boolean) {
    if (!this.ctx || !this.metronomeGain) return
    const osc = this.ctx.createOscillator()
    const env = this.ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(isAccent ? 1280 : 880, when)
    env.gain.setValueAtTime(isAccent ? 0.55 : 0.32, when)
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.045)
    osc.connect(env)
    env.connect(this.metronomeGain)
    osc.start(when)
    osc.stop(when + 0.05)
  }

  dispose() {
    this.stop()
    if (this.ctx) {
      void this.ctx.close()
      this.ctx = null
    }
  }
}
