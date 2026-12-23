import { buttons } from './fighters.js'
// Keep the original combo identifiers and action bits for all input devices.
const plain = {
  KeyW: buttons.W,
  KeyS: buttons.S,
  KeyA: buttons.A,
  KeyD: buttons.D,
  Space: buttons.Space,
  KeyJ: buttons.Z,
  KeyK: buttons.X,
  KeyE: buttons.Use,
  // Earlier keyboard bindings still work.
  KeyZ: buttons.Z,
  KeyX: buttons.X,
  KeyC: buttons.C,
  KeyR: buttons.R,
  KeyQ: buttons.Q,
  KeyF: buttons.F,
  KeyV: buttons.Ctrl,
}
const shifted = { KeyJ: buttons.C, KeyK: buttons.Q, KeyE: buttons.F }
const modifier = (code) => code === 'ShiftLeft' || code === 'ShiftRight'
export const isPlayKey = (code) => modifier(code) || !!plain[code]
export const keyNames = {
  keyboard: { Z: 'J', X: 'K', C: 'Shift + J', Q: 'Shift + K' },
  pad: { Z: 'X', X: 'Y', C: 'LB', Q: '↑' },
  touch: { Z: 'Strike', X: 'Lift', C: 'Pull', Q: 'Power' },
}
export function moveKeys(seq, device = 'keyboard', hero = 0) {
  return [...seq].map((k) =>
    device === 'touch' && hero === 3 && k === 'C'
      ? 'Bomb'
      : keyNames[device][k],
  )
}

// Bind a chord when the action key goes down. Releasing Shift first must
// never transform a tether into a punch or add a jump to the end of a dodge.
export function keyboard() {
  const held = new Map()
  let used = false
  const shift = () => held.has('ShiftLeft') || held.has('ShiftRight')
  return {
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
      if (chord || (shift() && code === 'KeyS')) used = true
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
const { sin, cos, atan2, hypot, exp } = Math
function approachAngle(heading, target, amount, limit) {
  const delta = atan2(sin(target - heading), cos(target - heading))
  return heading + Math.min(limit, Math.max(-limit, delta * amount))
}

// Keep movement and the camera on one horizontal bearing. Limit corrections
// from the anchor as we pass it, so a trailing rope cannot turn us around.
export function followYaw(p, yaw, mask, target, dt) {
  if (p.onFerry || p.trip) return yaw
  const side = Number(!!(mask & 8)) - Number(!!(mask & 4))
  const moving = !!(mask & 1),
    travel = !!(mask & 16)
  if (p.climbing) return approachAngle(yaw, p.yaw, 1 - exp(-dt * 6), dt * 2)
  if (target?.hp && !travel && !moving) {
    const x = target.x - p.x,
      z = target.z - p.z
    if (hypot(x, z) < 0.8) return yaw
    return approachAngle(yaw, atan2(x, -z), 1 - exp(-dt * 7), dt * 3.7)
  }
  if (side && (moving || travel)) yaw += side * dt * (travel ? 1.68 : 1.48)
  const r = p.rope
  if (r && !side) {
    const x = r.x - p.x,
      z = r.z - p.z
    const ahead = x * sin(yaw) - z * cos(yaw)
    if (ahead > 7) {
      yaw = approachAngle(yaw, atan2(x, -z), 1 - exp(-dt * 0.49), dt * 0.29)
    }
    if (p.vx * sin(yaw) - p.vz * cos(yaw) > 12)
      yaw = approachAngle(
        yaw,
        atan2(p.vx, -p.vz),
        1 - exp(-dt * 0.38),
        dt * 0.24,
      )
  }
  return yaw
}
