import { buttons as K } from './fighters.js'
import { mnb } from './layout.js'

export function moveKeys(code, device = 'keyboard', hero = 0, layout = mnb) {
  const keys =
    device === 'pad'
      ? { M: 'X', N: 'Y', B: 'B', J: 'LB', d: '↓' }
      : device === 'touch'
        ? { M: 'Strike', N: 'Tech', B: 'Dodge', J: 'Jump', d: '↓' }
        : {
            M: layout.strike,
            N: layout.launch,
            B: layout.dodge,
            J: 'Shift',
            d: 'S',
          }
  const labels = []
  if (code.startsWith('c')) labels.push(keys.B)
  if (code.startsWith('g')) labels.push(keys.d + ' + ' + keys.N)
  for (const c of code.startsWith('g') ? code.slice(2) : code) {
    if (c === 'd') break
    if (keys[c]) labels.push(keys[c])
  }
  if (code.includes('d')) labels.push(keys.d + ' + ' + keys.N)
  return labels
}
export function keyboard(layout = mnb) {
  const table = {
    KeyW: K.W,
    KeyA: K.A,
    KeyS: K.S,
    KeyD: K.D,
    Space: K.Space,
    ShiftLeft: K.Shift,
    ShiftRight: K.Shift,
  }
  for (const [action, bit] of Object.entries({
    strike: K.M,
    launch: K.N,
    dodge: K.B,
    use: K.Use,
    climb: K.Climb,
    dive: K.Ctrl,
    sprint: K.Sprint,
    power: K.R,
  }))
    table['Key' + layout[action]] = bit
  const down = new Set()
  const mask = () => {
    let m = 0
    for (const code of down) m |= table[code]
    return m
  }
  return {
    accepts: (code) => !!table[code],
    reset: () => down.clear(),
    mask,
    down(code) {
      const bit = table[code]
      if (!bit || down.has(code)) return 0
      const pressed = bit & ~mask()
      down.add(code)
      return pressed
    },
    up(code) {
      if (!down.delete(code)) return 0
      return table[code] & ~mask()
    },
  }
}
// Hold an ordered stream of transitions. Each tap carries its own view and
// direction, including two press/release cycles between rendered frames.
export function commandStream() {
  const queue = []
  let cancel = false
  return {
    reset() {
      queue.length = 0
      cancel = true
    },
    change(tap, release, mask, yaw, pitch) {
      if (!((tap | release) & ~15)) return
      const previous = queue.at(-1)
      if (
        !tap &&
        previous &&
        previous.tap & release &&
        !(previous.release & release)
      ) {
        previous.release |= release
        previous.mask &= ~release
        return
      }
      if (queue.length < 12) queue.push({ tap, release, mask, yaw, pitch })
    },
    sample(mask, yaw, pitch) {
      if (cancel) {
        cancel = false
        return { cancel: true, tap: 0, release: 0, mask: 0, yaw, pitch }
      }
      return queue.shift() || { mask, tap: 0, release: 0, yaw, pitch }
    },
  }
}
export function cameraKeys() {
  const axes = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }
  const held = new Set(),
    short = new Set()
  let t = 0
  return {
    reset() {
      held.clear()
      short.clear()
      t = 0
    },
    down(code) {
      if (!axes[code]) return false
      held.add(code)
      short.add(code)
      return true
    },
    up(code) {
      held.delete(code)
    },
    step(dt) {
      if (!held.size && !short.size) {
        t = 0
        return null
      }
      const rate = 1.25 + 1.85 * Math.min(1, t / 0.32)
      let yaw = 0,
        pitch = 0
      for (const code in axes) {
        const time = held.has(code) ? dt : short.has(code) ? 1 / 60 : 0
        yaw += axes[code][0] * time * rate
        pitch += axes[code][1] * time * rate * 0.61
      }
      t += dt
      short.clear()
      return { yaw, pitch }
    },
  }
}
export function inputCadence() {
  let mask = -1,
    age = 0
  return (frame) => {
    if (
      !frame.cancel &&
      !frame.tap &&
      !frame.release &&
      mask === frame.mask &&
      ++age < 3
    )
      return false
    age = 0
    mask = frame.mask
    return true
  }
}
