// Synthesize both the transient effects and a filtered wind loop on-device.
let ctx, out, windGain, windFilter, noise
export let muted = localStorage.muted === 'on'
export function enable() {
  if (!window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext()
    out = ctx.createGain()
    out.gain.value = muted ? 0 : 0.34
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -9
    out.connect(limiter).connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const wave = noise.getChannelData(0)
    for (let n = 0; n < wave.length; n++) wave[n] = Math.random() * 2 - 1
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    windGain = ctx.createGain()
    windGain.gain.value = 0
    windFilter = ctx.createBiquadFilter()
    windFilter.type = 'lowpass'
    source.connect(windFilter).connect(windGain).connect(out)
    source.start()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
}
export function wind(speed = 0) {
  if (!ctx) return
  const v = Math.min(1, Math.max(0, (speed - 8) / 54))
  windGain.gain.setTargetAtTime(v * v * 0.33, ctx.currentTime, 0.1)
  windFilter.frequency.setTargetAtTime(280 + v * 980, ctx.currentTime, 0.12)
}
export function toggle() {
  enable()
  muted = !muted
  localStorage.muted = muted ? 'on' : 'off'
  if (out) out.gain.setTargetAtTime(muted ? 0 : 0.34, ctx.currentTime, 0.008)
}
function tone(hz, to, length, volume, type = 'sine', delay = 0) {
  if (!ctx || muted) return
  const t = ctx.currentTime + delay,
    a = ctx.createGain()
  const o = type === 'noise' ? ctx.createBufferSource() : ctx.createOscillator()
  let filter
  if (type === 'noise') {
    o.buffer = noise
    filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    o.connect(filter).connect(a)
  } else {
    o.type = type
    o.connect(a)
  }
  const frequency = (filter || o).frequency
  frequency.setValueAtTime(hz, t)
  frequency.exponentialRampToValueAtTime(to, t + length)
  a.gain.setValueAtTime(0.001, t)
  a.gain.linearRampToValueAtTime(volume, t + 0.008)
  a.gain.exponentialRampToValueAtTime(0.0001, t + length)
  a.connect(out)
  o.start(t)
  o.stop(t + length)
}
export function sound(kind) {
  switch (kind) {
    case 'swing':
      tone(2300, 610, 0.22, 0.61, 'noise')
      tone(990, 225, 0.09, 0.15)
      tone(160, 440, 0.35, 0.16, 'triangle')
      break
    case 'hit':
      tone(210, 39, 0.23, 0.92, 'triangle')
      tone(3300, 80, 0.15, 0.72, 'noise')
      break
    case 'ko':
      tone(186, 26, 0.43, 0.6, 'triangle')
      tone(610, 1220, 0.42, 0.24)
      break
    case 'bomb':
      tone(96, 32, 0.6, 0.65)
      tone(6200, 120, 0.64, 0.9, 'noise')
      break
    case 'power':
      tone(72, 532, 0.55, 0.3, 'sawtooth')
      tone(620, 32, 0.9, 0.35, 'triangle')
      break
    case 'counter':
      tone(426, 1911, 0.22, 0.27)
      tone(864, 2460, 0.19, 0.18, 'triangle', 0.033)
      break
    case 'join':
    case 'win':
      ;[220, 330, 440, 660].forEach((v, i) =>
        tone(v, v, 0.34, 0.37, 'triangle', i * 0.093),
      )
      break
    case 'dash':
      tone(1100, 165, 0.35, 0.73, 'noise')
      tone(390, 42, 0.27, 0.24, 'triangle')
      break
    default:
      tone(550, 850, 0.1, 0.16, 'triangle')
  }
}
