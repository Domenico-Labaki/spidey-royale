// Shape the shared bind-pose mesh once per outfit. The same bone weights drive
// the surface and the costume in gameplay and in the character selector.
import { BufferAttribute } from 'three'
import joints from './bones.json' with { type: 'json' }

const bell = (x, center, width) => Math.exp(-(((x - center) / width) ** 2))
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Local longitudinal and radial coordinates along a limb, mirrored about X.
function axis(start, end) {
  const [x, y, z] = start,
    u = end[0] - x,
    v = end[1] - y,
    w = end[2] - z
  const length2 = u * u + v * v + w * w
  return (a, b, c) => {
    const t = ((a - x) * u + (b - y) * v + (c - z) * w) / length2
    return [t, a - x - u * t, b - y - v * t, c - z - w * t]
  }
}

export function sculpt(geo, kit) {
  if (kit > 2) return
  const { position, skinWeight, skinIndex } = geo.attributes
  // Keep the weave aligned to the original tailoring after expanding the mesh.
  geo.setAttribute('tailor', new BufferAttribute(position.array.slice(), 3))
  const cat = kit === 1,
    brute = kit === 2
  const power = cat ? 0.67 : brute ? 1.46 : 1
  const center = Object.fromEntries(
    joints.map(([name, parent, ...poses]) => [name, poses[kit]]),
  )
  const arm = axis(center.upperarm_l, center.lowerarm_l)
  const sleeve = axis(center.lowerarm_l, center.hand_l)
  const thigh = axis(center.thigh_l, center.calf_l)
  const shin = axis(center.calf_l, center.foot_l)
  const [sx, sy, sz] = center.upperarm_l
  const region = joints.map(([name]) => name.split('_')[0])
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)),
      y = position.getY(i),
      z = position.getZ(i)
    if (y >= 1.718 || y < 0.108) continue
    let upper = 0,
      lower = 0,
      quad = 0,
      calf = 0
    for (let j = 4 * i; j < 4 * i + 4; j++) {
      const weight = skinWeight.array[j]
      switch (region[skinIndex.array[j]]) {
        case 'upperarm':
          upper += weight
          break
        case 'lowerarm':
          lower += weight
          break
        case 'thigh':
          quad += weight
          break
        case 'calf':
          calf += weight
          break
      }
    }
    let dx = 0,
      dy = 0,
      dz = 0
    if (y > 1.0 && x < 0.34) {
      const front = smooth(0.022, 0.116, z)
      const back = smooth(0.003, -0.089, z)
      const core = 1 - smooth(0.01, 0.89, upper + lower)
      const width = 1 - smooth(0.148, 0.257, x)
      // Broad upper back, tapered external obliques and shoulder girdle.
      const taper =
        0.142 * power * bell(y, 1.482, 0.149) -
        (brute ? 0.104 : cat ? 0.112 : 0.14) * bell(y, 1.196, 0.128)
      dx += x * taper * core * width
      dz -= z * (cat ? 0.114 : 0.086) * bell(y, 1.2, 0.137) * width
      dz -=
        back *
        core *
        power *
        (0.025 * bell(y, 1.48, 0.135) * bell(x, 0.125, 0.086) +
          0.011 * bell(y, 1.337, 0.192) * bell(x, 0.044, 0.033) -
          0.005 * bell(y, 1.426, 0.2) * bell(x, 0, 0.024))
      const trap =
        bell(x, 0.125, 0.097) * bell(y, 1.652, 0.064) * smooth(1.718, 1.66, y)
      dy += trap * power * 0.012
      const deltoid = bell(x, sx + 0.032, 0.099) * bell(y, sy - 0.031, 0.108)
      dx += power * 0.031 * deltoid
      dy += power * 0.016 * deltoid * smooth(sy - 0.06, sy + 0.036, y)
      dz += power * 0.207 * deltoid * (z - sz)
      // The chest follows an arcing lower border toward the armpit.
      const pecY = y - 0.039 * smooth(0.093, 0.215, x)
      const pectoral =
        0.025 * bell(x, 0.088, 0.104) * bell(pecY, 1.499, 0.082) +
        0.006 * bell(x, 0.113, 0.077) * bell(pecY, 1.458, 0.041) -
        0.006 * bell(x, 0, 0.021) * bell(pecY, 1.503, 0.083) -
        0.004 * bell(x, 0.105, 0.095) * bell(pecY, 1.409, 0.024)
      dz += front * core * power * (cat ? 0.084 : 1) * pectoral
      // Paired abdominals and diagonal rib lines under the fitted fabric.
      const mid = y - 0.017 * smooth(0, 0.079, x)
      const ab =
        bell(mid, 1.355, 0.036) +
        bell(mid, 1.282, 0.036) +
        0.95 * bell(mid, 1.209, 0.036) +
        0.79 * bell(mid, 1.125, 0.052)
      const flank = x - 0.18 * (y - 1.26)
      const serratus =
        bell(y - x * 0.52, 1.324, 0.026) +
        bell(y - x * 0.52, 1.27, 0.028) +
        bell(y - x * 0.52, 1.216, 0.028)
      dz +=
        front *
        core *
        power *
        (cat ? 0.55 : 1) *
        (0.013 * ab * bell(x, 0.047, 0.038) -
          0.005 * bell(x, 0, 0.015) * bell(y, 1.297, 0.157) +
          0.008 * serratus * bell(flank, 0.109, 0.041))
    }
    if (upper > 0) {
      const [t, a, b, c] = arm(x, y, z)
      const belly =
        0.155 * bell(t, 0.549, 0.292) + 0.081 * bell(t, 0.196, 0.219)
      const biceps = 0.075 * bell(t, 0.58, 0.236) * smooth(-0.02, 0.027, c)
      const triceps = 0.072 * bell(t, 0.46, 0.273) * smooth(-0.011, -0.055, c)
      const f = power * upper * (belly + biceps + triceps)
      dx += a * f
      dy += b * f
      dz += c * f
    }
    if (lower > 0) {
      const [t, a, b, c] = sleeve(x, y, z)
      const f =
        power *
        lower *
        (0.148 * bell(t, 0.302, 0.29) + 0.061 * bell(t, 0.706, 0.246))
      dx += a * f
      dy += b * f
      dz += c * f
    }
    if (quad > 0) {
      const [t, a, b, c] = thigh(x, y, z)
      // A long lateral head and a shorter medial head just above the knee.
      const outer = smooth(-0.045, 0.052, a)
      const f =
        quad *
        power *
        (0.052 * bell(t, 0.578, 0.294) +
          0.043 * outer * bell(t, 0.577, 0.247) +
          0.088 * (1 - outer) * bell(t, 0.789, 0.135))
      dx += a * f
      dy += b * f
      dz += c * f
      dz +=
        quad *
        power *
        0.005 *
        bell(t, 0.61, 0.2) *
        bell(a, 0.015, 0.044) *
        smooth(0.017, 0.085, c)
    }
    // The flexed leg compresses the hip crease, especially during a high
    // swing. Keep volume low at the crease and graduate into the lower quad.
    if (y < 1.09 && y > 0.56 && z > 0) {
      const front = smooth(0.009, 0.147, z)
      const taper = bell(x, 0.14, 0.11) * smooth(1.09, 0.99, y)
      const crease = 0.027 * bell(y, 0.986, 0.118)
      const sweep = 0.025 * bell(y, 0.838, 0.112)
      dz -= (cat ? 0.46 : 1) * front * taper * (crease + sweep)
    }
    if (calf > 0) {
      const [t, a, b, c] = shin(x, y, z)
      const f =
        calf *
        power *
        (0.135 * bell(t, 0.34 - 0.68 * a, 0.235) + 0.035 * bell(t, 0.65, 0.19))
      dx += a * f
      dy += b * f
      dz += c * f
    }
    position.setXYZ(i, Math.sign(position.getX(i)) * (x + dx), y + dy, z + dz)
  }
  // Relax the transitions between adjacent muscle groups. Do this on the
  // indexed topology before normal calculation to avoid hard highlights.
  soften(geo)
  if (!brute) boots(geo, cat)
}

function soften(geo) {
  const p = geo.attributes.position.array,
    ix = geo.index.array
  const ring = new Float32Array(p.length)
  const count = new Uint8Array(p.length / 3)
  for (let i = 0; i < ix.length; i++) {
    const a = ix[i],
      b = ix[i % 3 === 2 ? i - 2 : i + 1]
    if (p[3 * a + 1] > 1.675 || p[3 * a + 1] < 0.145) continue
    count[a]++
    for (let j = 0; j < 3; j++) ring[3 * a + j] += p[3 * b + j]
  }
  for (let i = 0; i < count.length; i++) {
    if (!count[i]) continue
    const x = Math.abs(p[3 * i]),
      y = p[3 * i + 1]
    const amount =
      y < 1.1 ? 0.58 : 0.61 * smooth(0.196, 0.272, x) * smooth(0.53, 0.44, x)
    for (let j = 3 * i; j < 3 * i + 3; j++)
      p[j] += amount * (ring[j] / count[i] - p[j])
  }
}

// A closed toe box and a flat outsole replace the individual toe silhouettes.
// Profiles run heel to tip in mm, with a higher instep over the ankle.
function boots(geo, cat) {
  const profile = [
    [-50, 228, 2, 28, 26],
    [-46, 228, 17, 48, 8],
    [-39, 228, 29, 60, 0],
    [-17, 229, 41, 79, 0],
    [23, 231, 46, 82, 0],
    [54, 232, 49, 82, 0],
    [86, 233, 51, 91, 1],
    [117, 233, 54, 80, 1],
    [147, 233, 57, 66, 0],
    [179, 232, 58, 58, 0],
    [201, 230, 56, 52, 0],
    [224, 226, 51, 46, 0],
    [241, 220, 43, 42, 0],
    [253, 214, 34, 38, 1],
    [263, 208, 21, 33, 5],
    [268, 208, 10, 27, 10],
    [269, 208, 0, 18, 18],
  ]
  const p = [],
    weights = [],
    bones = [],
    ix = Array.from(geo.index.array)
  const n = 24,
    base = geo.attributes.position.count
  const rounded = (v) => Math.sign(v) * Math.abs(v) ** 0.74
  for (const side of [-1, 1]) {
    const joint = joints.findIndex(
      ([name]) => name === (side === 1 ? 'foot_l' : 'foot_r'),
    )
    const start = base + p.length / 3
    for (const [row, [z, x, r, top, bottom]] of profile.entries()) {
      for (let j = 0; j < n; j++) {
        const a = (2 * Math.PI * j) / n
        const u = rounded(Math.cos(a)),
          v = rounded(Math.sin(a))
        const b = start + row * n + j,
          c = start + row * n + ((j + 1) % n)
        p.push(
          side * (x + u * r - (cat ? 18 : 0)) * 0.001,
          (bottom + (0.5 + 0.5 * v) * (top - bottom)) * 0.001,
          (z + (cat ? Math.max(0, 15 - z * 0.042) : 0)) * 0.001,
        )
        weights.push(1, 0, 0, 0)
        bones.push(joint, 0, 0, 0)
        if (row) {
          if (side === 1) ix.push(b - n, c - n, b, c - n, c, b)
          else ix.push(b - n, b, c - n, c - n, b, c)
        }
      }
    }
  }
  for (const [name, data] of [
    ['position', p],
    ['tailor', p],
    ['skinWeight', weights],
    ['skinIndex', bones],
  ]) {
    const attr = geo.attributes[name],
      array = attr.array
    const extended = new array.constructor(array.length + data.length)
    extended.set(array)
    extended.set(data, array.length)
    geo.setAttribute(name, new BufferAttribute(extended, attr.itemSize))
  }
  geo.setIndex(ix)
}
