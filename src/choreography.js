// Each technique specifies the striking side, torso yaw, forward lean,
// lateral lean and (for aerial spins) the axis of one full rotation.
// Positive side is the left limb in the model's local coordinates.
const clips = {
  ZX: ['elbow', -1, 0.8, 0.16, -0.18],
  XZ: ['jab', 1, 0.48, 0.21, 0.13],
  XZZ: ['hook', -1, 0.89, 0.25, 0.11],
  XZX: ['heel', 1, 0.36, -0.34, 0.28, 'y'],
  XZZX: ['hammer', 1, 0.13, 0.7, 0.02],
  CZ: ['jab', -1, 0.49, 0.41, -0.13],
  CZX: ['wheel', -1, 0.53, -0.3, 0.26, 'y'],
  ZZX: ['rise', 1, 0.58, -0.32, 0.18],
  C: ['cast', 1, 0.48, 0.09, -0.09],
  CX: ['rise', -1, 0.65, -0.18, -0.15],
  ZXX: ['hammer', -1, 0.31, 0.57, -0.16],
  ZZXZ: ['wheel', 1, 0.76, -0.21, 0.31, 'y'],
  ZC: ['cast', -1, 0.72, 0.14, 0.21],
  ZCX: ['rise', 1, 0.79, -0.29, 0.26],
  ZCXZ: ['heel', -1, 0.75, -0.31, -0.31],
  CZZ: ['hook', 1, 0.75, 0.3, -0.17],
  XC: ['cast', 1, 0.56, 0.24, 0.26],
  XCX: ['axe', 1, 0.21, 0.28, -0.1, 'x'],
  ZZXC: ['cast', -1, 0.44, -0.24, 0.32],
  ZZXCZ: ['heel', 1, 0.65, -0.33, 0.47, 'y'],
  ZZXCZX: ['axe', -1, 0.32, 0.28, -0.24, 'x'],
  XZZC: ['highCast', 1, 0.43, -0.37, 0.15],
  XZZCZ: ['elbow', 1, 0.98, 0.28, -0.37],
  XZZCZX: ['stomp', 1, 0.05, -0.19, 0.02],
  CZXZ: ['backfist', -1, 0.94, 0.24, 0.29],
  CZXZC: ['snare', -1, 0.12, -0.27, 0.02],
  CZXZCX: ['hammer', -1, 0.37, 0.48, -0.32, 'y'],
  ZCXZZ: ['backfist', 1, 0.83, 0.25, -0.26],
  ZCXZZX: ['wheel', -1, 0.74, -0.37, -0.47, 'y'],
  XCZ: ['jab', 1, 0.66, 0.34, -0.27],
  XCZZ: ['scissors', 1, 0.53, -0.32, 0.53, 'z'],
}
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
const blend = (a, b, f) => a + (b - a) * f

export function technique(combo, k, phase, air) {
  const clip = clips[combo]
  if (!clip) return null
  const [kind, side, yaw, lean, roll, spin] = clip
  // The lighter fighter snaps through earlier, the heavier fighter
  // compresses longer before the shoulders follow the hip turn.
  const impact = [0.42, 0.36, 0.49, 0.43, 0.45][k]
  const load = ease(phase / 0.18) * (1 - ease((phase - 0.18) / (impact - 0.18)))
  const drive = ease((phase - 0.14) / (impact - 0.14))
  const weight = ease(phase / 0.13) * (1 - ease((phase - 0.62) / 0.38))
  const finish = ease((phase - impact) / 0.37)
  const hip = ease((phase - 0.07) / (impact - 0.07)) - load * 0.47
  const turn = (drive - load * 0.72) * weight
  const reach = [1, 1.13, 0.84, 0.98, 0.89][k]
  const sweep =
    air || spin === 'y' ? side * Math.PI * 2 * ease(phase / 0.94) : 0
  return {
    kind,
    side,
    load,
    drive,
    finish,
    weight,
    reach,
    yaw: side * yaw * turn,
    lean: lean * turn,
    roll: roll * turn * reach,
    hip: side * yaw * hip * weight * 0.4,
    sink: load * (k === 2 ? 0.22 : 0.12),
    spinX: spin === 'x' ? sweep : 0,
    spinY: spin === 'y' ? sweep : 0,
    spinZ: spin === 'z' ? sweep : 0,
  }
}

// Return local joint angles at the current phase. Tuck before extension,
// keep the other arm in guard, then let the hips carry the follow-through.
export function limbs(m, s, air, k) {
  const lead = s === m.side
  const { kind, load, drive, finish, reach } = m
  const snap = drive * (1 - 0.36 * finish)
  let arm = -0.48,
    spread = 0.33,
    twist = 0.13,
    elbow = -1.61,
    thigh = air ? (lead ? -1.14 : -0.3) : lead ? -0.37 : -0.19,
    knee = air ? (lead ? 1.52 : 0.81) : lead ? 0.48 : 0.27,
    outward = 0.21
  if (
    kind === 'axe' ||
    kind === 'stomp' ||
    kind === 'scissors' ||
    kind === 'heel' ||
    kind === 'wheel'
  ) {
    const both = kind === 'stomp'
    arm = lead ? -0.28 : -1.06
    spread = 0.47 + 0.77 * snap * reach
    elbow = -1.23 + 0.91 * snap
    if (lead || both) {
      const high = kind === 'axe' ? -2.45 : -1.59
      const point = kind === 'stomp' ? -0.22 : kind === 'axe' ? -0.52 : -1.91
      thigh = blend(high, point, drive) + finish * 0.52
      knee = blend(kind === 'axe' ? 0.46 : 1.96, 0.075, snap)
      outward = both ? 0.15 : kind === 'wheel' ? 0.24 + 0.95 * snap : 0.29
    } else if (kind === 'scissors') {
      thigh = 0.85 - 2.56 * finish
      knee = 0.19 + load
      outward = 0.44
    } else if (air) {
      thigh = 0.28
      knee = 1.53
    }
  } else if (kind === 'hammer') {
    arm = -2.79 + 2.38 * drive
    spread = 0.34 - 0.19 * snap
    elbow = -1.23 + 1.1 * snap
    if (air && lead) {
      thigh = -1.72 + drive
      knee = 1.85 - drive
    }
  } else if (lead || kind === 'snare') {
    if (kind === 'rise') {
      arm = 0.39 - 2.96 * drive
      elbow = -1.55 + 0.89 * snap
      spread = 0.28
    } else if (kind === 'elbow' || kind === 'hook' || kind === 'backfist') {
      const back = kind === 'backfist'
      arm = -0.53 - snap
      spread = back ? 0.16 + 1.2 * snap : 1.42 - 0.94 * snap
      twist = back ? -1.1 * snap : 0.89 * snap
      elbow = kind === 'elbow' ? -2.05 : back ? -1.81 + 1.69 * snap : -1.06
    } else {
      const cast = kind !== 'jab'
      arm = -0.16 - (kind === 'highCast' ? 2.56 : 1.37) * snap
      spread = kind === 'snare' ? 0.83 - 0.64 * snap : 0.38 - 0.24 * snap
      elbow = -1.54 + 1.47 * snap
      if (cast && k === 3) arm -= 0.96 * load
      if (cast && k === 2) spread += 0.27
      if (k === 1) twist -= 0.68 * snap
    }
  }
  return {
    arm,
    spread: s * spread,
    twist: s * twist,
    elbow,
    thigh,
    knee,
    outward: s * outward,
  }
}
