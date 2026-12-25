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
// Choose the movement action on key-down. Holding a sprint through a
// collision must not silently turn it into a climb or dive.
function mobility(actor) {
  if (actor?.climbing || actor?.wall) return K.Climb | K.Sprint
  if (actor?.swimming) return K.Ctrl
  if (
    !actor ||
    actor.ground ||
    actor.rope ||
    actor.gliding ||
    actor.travelTicks
  )
    return K.Sprint
  return K.Ctrl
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
    ['Key' + layout.strike]: K.M,
    ['Key' + layout.launch]: K.N,
    ['Key' + layout.dodge]: K.B,
    ['Key' + layout.mobility]: mobility,
  }
  const modifier = 'Key' + layout.utility
  const combos = {
    ['Key' + layout.strike]: K.Use,
    ['Key' + layout.launch]: K.R,
    ['Key' + layout.dodge]: 'moves',
    ['Key' + layout.mobility]: 'track',
  }
  const down = new Map()
  let used = false,
    ui = ''
  const mask = () => {
    let m = 0
    for (const bits of down.values()) m |= bits
    return m
  }
  return {
    accepts: (code) => code === modifier || Object.hasOwn(table, code),
    reset() {
      down.clear()
      used = false
      ui = ''
    },
    shortcutsHeld: () => down.has(modifier),
    consumeUI() {
      const action = ui
      ui = ''
      return action
    },
    mask,
    down(code, actor) {
      if (down.has(code)) return 0
      if (code === modifier) {
        used = false
        down.set(code, 0)
        return 0
      }
      let bit = table[code]
      if (!bit) return 0
      if (down.has(modifier) && combos[code]) {
        used = true
        bit = combos[code]
        if (typeof bit === 'string') {
          ui = bit
          bit = 0
        }
      }
      if (bit === mobility) bit = mobility(actor)
      const pressed = bit & ~mask()
      down.set(code, bit)
      return pressed
    },
    up(code) {
      if (!down.has(code)) return 0
      if (code === modifier && !used) ui = 'map'
      const bit = down.get(code)
      down.delete(code)
      return bit & ~mask()
    },
  }
}
// Hold an ordered stream of transitions. Each tap carries its own view and
// direction, including two press/release cycles between rendered frames.
export function commandStream() {
  const queue = []
  let cancel = false
  let firstSpace = -Infinity,
    firstShift = -Infinity
  const resetChords = () => {
    firstSpace = firstShift = -Infinity
  }
  return {
    reset() {
      resetChords()
      queue.length = 0
      cancel = true
    },
    change(tap, release, mask, yaw, pitch, time = performance.now()) {
      if (!((tap | release) & ~15)) return
      // Measure real presses before the 30 Hz queue. A long swing followed
      // by a quick release/recast stays a normal transfer. A pair of short
      // presses asks for the brake, even within one display frame.
      const chord = K.Space | K.Shift
      if (tap & chord) {
        const span = tap & K.Space ? time - firstShift : time - firstSpace
        if (((mask | tap) & chord) === chord || (span >= 0 && span <= 105)) {
          // Allow two quick, slightly staggered taps in either order.
          // Supply a complete edge only for a partner already released.
          const partner = chord & ~(mask | tap)
          tap |= partner
          release |= partner
          resetChords()
        } else if (tap & K.Space) {
          if (time - firstSpace <= 285) {
            tap |= K.Brake
            resetChords()
          } else firstSpace = time
        } else firstShift = time
      }
      if (tap & (K.M | K.N | K.B)) resetChords()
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
