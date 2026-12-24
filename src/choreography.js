import { Vector3 } from 'three'
import { actionDuration, contactTime } from './fighters.js'

// The body winds in opposition to the striking shoulder. Columns are
// lead hand/foot, height of impact, approach from the side and body turn.
// Separate paths for finishers, reversals and directional throws.
const paths = {
  M: [1, 1.54, 0.05, 0.34],
  MM: [-1, 1.43, 0.4, 0.82],
  MMM: [1, 1.41, 0.25, 0.55],
  MMN: [-1, 0.3, 0.84, 0.94],
  N: [1, 1.49, 0.17, 0.39],
  NM: [-1, 1.32, 0.72, 0.87],
  NMM: [-1, 1.65, 0.56, 0.63],
  NMN: [1, 1.03, 0.18, 0.26],
  MN: [-1, 1.78, 0.14, 0.53],
  MNJM: [1, 1.36, 0.21, 0.62],
  MNJN: [-1, 1.65, 0.24, 0.61],
  MNJMM: [-1, 1.19, 0.13, 0.42],
  MNJMN: [1, 0.86, 0.33, 0.49],
  MNJNN: [1, 0.24, 0.08, 0.12],
  aM: [-1, 1.29, 0.52, 0.46],
  aN: [1, 1.28, 0.52, 0.51],
  aMM: [1, 1.53, 0.65, 0.83],
  aMN: [-1, 0.67, 0.15, 0.22],
  aNM: [1, 1.48, 0.51, 0.79],
  aNN: [-1, 0.17, 0.31, 0.28],
  tM: [-1, 1.17, 0.1, 0.22],
  tN: [-1, 1.28, 0.25, 0.37],
  tMM: [1, 0.72, 0.56, 0.82],
  tNM: [1, 0.11, 0.23, 0.24],
  cM: [-1, 1.64, 0.32, 0.77],
  cN: [1, 1.35, 0.18, 0.67],
  cMM: [1, 1.22, 0.4, 0.91],
  cNM: [1, 1.65, 0.3, 0.85],
  gN: [1, 1.41, 0.08, 0.22],
  gNM: [-1, 1.27, 0.24, 0.76],
  gNN: [1, 1.62, 0.57, 0.75],
  gNdN: [-1, 0.65, 0.48, 0.61],
  wM: [-1, 1.52, 0.35, 0.31],
  wN: [-1, 1.59, 0.07, 0.27],
  wMN: [1, 0.54, 0.08, 0.26],
  wNM: [1, 1.25, 0.37, 0.51],
}
const curves = [
  // shoulder rotation, compression, reach, cross-body movement
  [1, 0.15, 1, 0.16],
  [1.21, 0.135, 1.06, 0.29],
  [0.76, 0.24, 0.91, 0.1],
  [0.9, 0.17, 0.96, 0.2],
]
export const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const defaults = [1, 1.46, 0.16, 0.31]
const temp = new Vector3()

// Animate in simulation seconds. The maximum extension is on the same
// tick as the server's contact test, regardless of render frame rate.
export function sampleAttack(p) {
  const a = p.action,
    code = p.combo || '',
    k = p.k ?? 0
  if (!a || !(p.anim > 0)) return null
  const duration = actionDuration(a, code, k)
  const contact = a === 8 ? duration * 0.44 : contactTime(a, code, k)
  const elapsed = Math.max(0, duration - p.anim)
  const u = elapsed / contact
  const after = Math.max(0, (elapsed - contact) / (duration - contact))
  const load = smooth(u * 2.5) * (1 - smooth((u - 0.4) / 0.6))
  const reach = smooth((u - 0.28) / 0.72) * (1 - smooth((after - 0.12) / 0.88))
  const weight = smooth(u * 2.35) * (1 - smooth((after - 0.28) / 0.72))
  const [s, height, arc, turn] = paths[code] || defaults
  const [rotation, sink, length, cross] = curves[k] || curves[0]
  const side = (k === 1 ? -1 : 1) * s
  const kick = a === 3 || a === 12 || a === 15
  const sweep = a === 12
  const overhead = a === 5 || (a === 9 && code === 'gNdN')
  const vault = a === 11
  const both = a === 7 || a === 9 || overhead || (a === 6 && k === 2)
  const drive = smooth(u) * (1 - smooth(after))
  const follow = smooth(after * 2.8) * (1 - smooth((after - 0.41) / 0.59))
  // The striking hand stays on the line of attack. The opposite arm
  // travels past the ribs on recovery to counter the momentum.
  return {
    a,
    side,
    kick,
    sweep,
    overhead,
    vault,
    both,
    contact,
    elapsed,
    load,
    reach,
    weight,
    height,
    arc,
    drive,
    cross,
    length,
    follow,
    yaw: -side * turn * rotation * (reach - 0.48 * load + 0.47 * follow),
    drop:
      sink *
      (load + (sweep ? 0.96 : vault ? -0.27 : a === 8 ? 1.56 : 0.22) * drive),
    lean:
      (overhead ? 0.69 : a === 4 ? -0.24 : kick ? -0.34 : vault ? 0.52 : 0.22) *
        reach -
      0.11 * load,
    roll:
      side *
      (kick
        ? 0.31
        : vault
          ? 0.62
          : a === 8
            ? 0.69
            : a === 10
              ? -0.24
              : k === 1
                ? 0.28
                : 0.12) *
      drive,
  }
}

// Blend the physical pose toward wind-up and contact targets in body
// coordinates. A real grip and a held line have priority over a free hand.
export function strikeTargets(m, s, hand, foot, opponent, inAir, k) {
  const { a, reach, weight, load, height, side, arc, drive, cross, follow } = m
  const lead = s === side
  if (a === 8) {
    hand.lerp(
      temp.set(s * (0.3 + drive * 0.16), 1.19 + drive * 0.18, 0.46),
      weight,
    )
    return
  }
  if (m.kick) {
    hand.lerp(
      temp.set(
        s * (0.44 + 0.29 * reach),
        1.18 + 0.26 * drive,
        (lead ? -0.38 : 0.41) * reach + 0.17,
      ),
      weight,
    )
    if (lead) {
      const lateral = m.sweep ? 0.79 : arc * 0.63
      foot.lerp(
        temp.set(s * (0.23 + lateral * load), 0.59 + 0.27 * load, 0.21),
        weight,
      )
      let y = height
      if (opponent && a !== 15 && !m.sweep)
        y += Math.max(-0.3, Math.min(0.28, (opponent.y - 1.33) * 0.8))
      foot.lerp(
        temp.set(s * (0.09 - lateral * follow), y, a === 15 ? 0.62 : 1.09),
        reach,
      )
    } else if (inAir) foot.lerp(temp.set(s * 0.26, 0.78, -0.44), weight)
    return
  }
  if (!lead && !m.both) {
    const cover = 1 - drive
    hand.lerp(
      temp.set(
        s * (0.26 + arc * 0.22),
        1.1 + cover * 0.43,
        0.47 - 0.61 * drive,
      ),
      weight,
    )
    if (inAir) foot.lerp(temp.set(s * 0.23, 0.85, -0.54), weight)
    return
  }
  let y = height,
    x = s * (m.both ? 0.16 : 0.04),
    z = 0.92 * m.length
  let startY = 1.28,
    startZ = 0.27,
    startX = s * (0.36 + arc * 0.45)
  if (m.overhead) {
    startY = 2.12
    startZ = -0.12
  }
  if (a === 4) {
    startY = 0.82
    startZ = 0.13
  }
  if (a === 6 && k === 3) {
    startY = 1.85
    startZ = -0.36
  }
  if (a === 13) {
    startX = s * 0.62
    y += 0.16
    z = 0.34
    x = -s * 0.18
  }
  if (m.vault) {
    startY = 0.94
    startZ = 0.57
    startX = s * 0.49
    x -= s * cross
  }
  if (a === 9) {
    startX = -s * 0.16
    startZ = 0.68
    startY = 1.3
  }
  if (opponent && a !== 6 && a !== 13) {
    x += Math.max(-0.44, Math.min(0.44, opponent.x * 0.68))
    y += Math.max(-0.41, Math.min(0.38, opponent.y - 1.33))
    z = Math.max(0.36, Math.min(z, opponent.z - 0.17))
  }
  hand.lerp(temp.set(startX, startY, startZ), weight)
  hand.lerp(temp.set(x - s * follow * (arc + cross), y, z), reach)
  if (inAir || m.vault) {
    if (m.vault && !inAir && !lead) return
    foot.lerp(
      temp.set(s * 0.24, lead ? 0.67 : 0.43, lead ? 0.48 : -0.52),
      weight,
    )
  }
}
