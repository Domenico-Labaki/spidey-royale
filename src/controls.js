import { buttons } from './fighters.js'
import { classic } from './layout.js'
// Keep the original combo identifiers and action bits for all input devices.
const base = {
  KeyW: buttons.W,
  KeyS: buttons.S,
  KeyA: buttons.A,
  KeyD: buttons.D,
  Space: buttons.Space,
  // Earlier keyboard bindings still work.
  KeyZ: buttons.Z,
  KeyX: buttons.X,
  KeyC: buttons.C,
  KeyR: buttons.R,
  KeyQ: buttons.Q,
  KeyF: buttons.F,
  KeyV: buttons.Ctrl,
}
const modifier = (code) => code === 'ShiftLeft' || code === 'ShiftRight'
export const keyNames = {
  pad: { Z: 'X', X: 'Y', C: 'LB', Q: '↑' },
  touch: { Z: 'Strike', X: 'Lift', C: 'Pull', Q: 'Power' },
}
export function moveKeys(seq, device = 'keyboard', hero = 0, layout = classic) {
  const { strike, launch } = layout
  const labels =
    device === 'keyboard'
      ? { Z: strike, X: launch, C: 'Shift + ' + strike, Q: 'Shift + ' + launch }
      : keyNames[device]
  return [...seq].map((k) =>
    device === 'touch' && hero === 3 && k === 'C' ? 'Bomb' : labels[k],
  )
}

// Bind a chord when the action key goes down. Releasing Shift first must
// never transform a tether into a punch or add a jump to the end of a dodge.
export function keyboard(layout = classic) {
  const plain = { ...base }
  for (const letter of Object.values(layout)) delete plain['Key' + letter]
  const strike = 'Key' + layout.strike,
    launch = 'Key' + layout.launch,
    use = 'Key' + layout.use
  Object.assign(plain, {
    [strike]: buttons.Z,
    [launch]: buttons.X,
    [use]: buttons.Use,
  })
  const shifted = { [strike]: buttons.C, [launch]: buttons.Q, [use]: buttons.F }
  const held = new Map()
  let used = false
  const shift = () => held.has('ShiftLeft') || held.has('ShiftRight')
  return {
    accepts: (code) => modifier(code) || !!plain[code],
    reset: () => {
      held.clear()
      used = false
    },
    down(code) {
      if (held.has(code)) return 0
      if (modifier(code)) {
        if (!shift()) used = held.has('KeyS')
        held.set(code, 0)
        return 0
      }
      const chord = shift() && shifted[code]
      if (chord || (shift() && plain[code] === buttons.S)) used = true
      const bit = chord || plain[code]
      held.set(code, bit)
      return bit
    },
    up(code, climbing = false) {
      if (!held.delete(code)) return 0
      return modifier(code) && !shift() && !used && !climbing
        ? buttons.Shift
        : 0
    },
    mask(climbing) {
      if (climbing) used = true
      let mask = 0
      for (const bit of held.values()) mask |= bit
      if (shift() && !(mask & (buttons.C | buttons.Q | buttons.F))) {
        if (mask & buttons.S) return (mask & ~buttons.S) | buttons.Ctrl
        if (mask & buttons.W) mask |= buttons.Climb
      }
      return mask
    },
  }
}

// Only explicit look input can turn the player's camera. Keep a small
// impulse for very short taps that begin and end between animation frames.
export function cameraKeys() {
  const held = new Set()
  const pending = new Set()
  let time = 0
  return {
    down(code) {
      if (!['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(code))
        return false
      if (!held.has(code)) pending.add(code)
      held.add(code)
      return true
    },
    up(code) {
      held.delete(code)
    },
    reset() {
      held.clear()
      pending.clear()
      time = 0
    },
    step(dt) {
      if (!held.size && !pending.size) {
        time = 0
        return null
      }
      const axis = (code) =>
        held.has(code) ? dt : pending.has(code) ? 1 / 60 : 0
      const speed = 1.35 + 1.35 * Math.min(1, time / 0.24)
      const yaw = (axis('ArrowRight') - axis('ArrowLeft')) * speed
      const pitch = (axis('ArrowDown') - axis('ArrowUp')) * speed * 0.63
      pending.clear()
      time += dt
      return { yaw, pitch }
    },
  }
}

// The host holds the last mask between packets. Match the snapshot cadence
// for continuous steering, but send every changed button on its own tick.
export function inputCadence() {
  let previous = -1
  let ticks = 0
  return ({ mask, tap }) => {
    ticks++
    if (!tap && mask === previous && ticks < 3) return false
    previous = mask
    ticks = 0
    return true
  }
}
