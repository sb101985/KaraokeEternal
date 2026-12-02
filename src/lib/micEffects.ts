// Baylor Lab: live mic effects for the player computer.
// mic → mono → clean-up EQ → leveler → volume → speakers, with reverb and echo sends.
// Only used when a mic is plugged into the computer running the player and the
// feature is turned on; a separate mixer/PA doesn't need it.
import { MicDevice, MicSettings } from 'shared/types'

export const MIC_ON = 'on'

interface Graph {
  ctx: AudioContext
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  presence: BiquadFilterNode
  mud: BiquadFilterNode
  out: GainNode
  reverbSend: GainNode
  echoSend: GainNode
}

const makeImpulse = (ctx: AudioContext, seconds = 2.2, decay = 3) => {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
    }
  }
  return buf
}

const describeError = (err: unknown) => {
  const name = (err as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The browser on the player computer blocked the microphone. Allow it in the site settings there.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone was found on the player computer.'
  if (name === 'NotReadableError') return 'The microphone is busy in another app on the player computer.'
  return 'The microphone couldn’t be started on the player computer.'
}

class MicEngine {
  private graph: Graph | null = null
  private streamKey = ''
  private chain: Promise<string> = Promise.resolve('')

  /** apply settings; calls are run one at a time so quick slider changes can't race */
  apply (s: MicSettings): Promise<string> {
    this.chain = this.chain.then(() => this.doApply(s), () => this.doApply(s))
    return this.chain
  }

  async resume (): Promise<string | null> {
    if (this.graph?.ctx.state === 'suspended') {
      await this.graph.ctx.resume().catch(() => {})
      return this.status()
    }
    return null
  }

  stop () {
    if (!this.graph) return
    this.graph.stream.getTracks().forEach(t => t.stop())
    this.graph.ctx.close().catch(() => {})
    this.graph = null
    this.streamKey = ''
  }

  private status () {
    if (!this.graph) return ''
    return this.graph.ctx.state === 'running' ? MIC_ON : 'Click once in the player window to start the mic.'
  }

  private async doApply (s: MicSettings): Promise<string> {
    if (!s.isEnabled) {
      this.stop()
      return ''
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.stop()
      return 'Mic effects need the player opened over https (karaoke.baylorlab.com).'
    }

    const key = `${s.deviceId}|${s.isNoiseReduced}`
    if (!this.graph || key !== this.streamKey) {
      this.stop()
      try {
        this.graph = await this.build(s)
        this.streamKey = key
      } catch (err) {
        this.stop()
        return describeError(err)
      }
    }

    const g = this.graph
    const t = g.ctx.currentTime
    g.out.gain.setTargetAtTime(s.volume, t, 0.03)
    g.presence.gain.setTargetAtTime(s.clarity * 8, t, 0.03)
    g.mud.gain.setTargetAtTime(-s.clarity * 5, t, 0.03)
    g.reverbSend.gain.setTargetAtTime(s.reverb * 0.7, t, 0.03)
    g.echoSend.gain.setTargetAtTime(s.echo * 0.55, t, 0.03)

    if (g.ctx.state === 'suspended') await g.ctx.resume().catch(() => {})
    return this.status()
  }

  private async build (s: MicSettings): Promise<Graph> {
    const audio: MediaTrackConstraints & { latency?: number } = {
      echoCancellation: false,
      autoGainControl: false,
      noiseSuppression: s.isNoiseReduced,
      latency: 0,
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: s.deviceId ? { ...audio, deviceId: { exact: s.deviceId } } : audio })
    } catch (err) {
      // a mic that was unplugged: fall back to the default one
      if (!s.deviceId || (err as { name?: string })?.name !== 'OverconstrainedError') throw err
      stream = await navigator.mediaDevices.getUserMedia({ audio })
    }

    const ctx = new AudioContext({ latencyHint: 'interactive' })
    const source = ctx.createMediaStreamSource(stream)

    // fold stereo interfaces (mic on one side) down to mono so the voice is centered
    const mono = ctx.createGain()
    mono.channelCount = 1
    mono.channelCountMode = 'explicit'
    mono.channelInterpretation = 'speakers'

    const highpass = ctx.createBiquadFilter()
    highpass.type = 'highpass'
    highpass.frequency.value = 95

    const mud = ctx.createBiquadFilter()
    mud.type = 'peaking'
    mud.frequency.value = 300
    mud.Q.value = 0.9

    const presence = ctx.createBiquadFilter()
    presence.type = 'peaking'
    presence.frequency.value = 3600
    presence.Q.value = 0.8

    // gentle leveler so quiet and loud singers sit closer together
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -26
    comp.knee.value = 12
    comp.ratio.value = 4
    comp.attack.value = 0.004
    comp.release.value = 0.18

    const out = ctx.createGain()

    source.connect(mono).connect(highpass).connect(mud).connect(presence).connect(comp).connect(out)
    out.connect(ctx.destination)

    // reverb
    const reverbSend = ctx.createGain()
    const convolver = ctx.createConvolver()
    convolver.buffer = makeImpulse(ctx)
    out.connect(reverbSend).connect(convolver).connect(ctx.destination)

    // echo (slapback with soft repeats)
    const echoSend = ctx.createGain()
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.3
    const feedback = ctx.createGain()
    feedback.gain.value = 0.32
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 3200
    out.connect(echoSend).connect(delay).connect(tone).connect(ctx.destination)
    tone.connect(feedback).connect(delay)

    return { ctx, stream, source, presence, mud, out, reverbSend, echoSend }
  }
}

export const micEngine = new MicEngine()

export const listMicDevices = async (): Promise<MicDevice[]> => {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  try {
    const all = await navigator.mediaDevices.enumerateDevices()
    return all
      .filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
  } catch {
    return []
  }
}
