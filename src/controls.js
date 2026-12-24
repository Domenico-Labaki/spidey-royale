import { buttons } from './fighters.js'
import { classic } from './layout.js'
// Keep the original combo identifiers and action bits for all input devices.
const base = {
  KeyW: buttons.W,
  KeyS: buttons.S,
  KeyA: buttons.A,
  KeyD: buttons.D,
  Space: buttons.Space,
  ArrowUp: buttons.W,
  ArrowDown: buttons.S,
  ArrowLeft: buttons.A,
  ArrowRight: buttons.D,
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
        if (!shift()) used = held.has('KeyS') || held.has('ArrowDown')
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
  const moving = !!(mask & (buttons.W | buttons.S)),
    travel = !!(mask & buttons.Space)
  // Both keyboard direction sets feed this bearing. Left and right turn
  // even on their own, and steering takes precedence over combat tracking.
  if (p.climbing && !side)
    return approachAngle(yaw, p.yaw, 1 - exp(-dt * 6), dt * 2)
  if (side) return yaw + side * dt * (travel ? 1.85 : moving ? 1.7 : 2.22)
  if (target?.hp && !travel && !moving) {
    const x = target.x - p.x,
      z = target.z - p.z
    if (hypot(x, z) < 0.8) return yaw
    return approachAngle(yaw, atan2(x, -z), 1 - exp(-dt * 7), dt * 3.7)
  }
  const r = p.rope
  if (r) {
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
