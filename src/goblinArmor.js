// Green Goblin's articulated exoskeleton. Dimensions in mm, measured at the
// bony landmarks of the game mesh in its bind pose. Each rigid group rides
// its own bone, leaving flex zones at the elbows, knees, groin and shoulder.
import * as T from 'three'
import definitions from './bones.json' with { type: 'json' }

const { sin, cos, PI, abs, pow, min, max, sqrt } = Math
const V = T.Vector3
const joints = Object.fromEntries(
  definitions.map(([name, , p]) => [name, new V(...p).multiplyScalar(1000)]),
)
const mix = (a, b, u) => a + (b - a) * u
const unit = (x) => min(1, max(0, x))
const sq = (x) => x * x
const colors = {
  lacquer: 0x228c55,
  jade: 0x197347,
  dark: 0x0e4f39,
  pale: 0x70bd7d,
  edge: 0x83c692,
  sole: 0x142428,
  obsidian: 0x071918,
  groove: 0x0b3329,
  grey: 0x4c6268,
  lime: 0x9dff67,
  amber: 0xffaf1e,
}
const tint = Object.fromEntries(
  Object.entries(colors).map(([key, value]) => [key, new T.Color(value)]),
)
const db = new Map()

// The engraved alloys pick up narrow strip lights from the suit's local
// environment. Preserve normal lighting and sky reflections on the plates.
const finish = new T.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.59,
  roughness: 0.315,
  side: T.DoubleSide,
})
finish.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'varying vec3 localPlate;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n localPlate=position;',
    )
  shader.fragmentShader =
    'varying vec3 localPlate;\n' +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
 vec3 v=normalize(vViewPosition);
 vec3 reflected=reflect(-v,normal);
 float rim=pow(1.-abs(dot(normal,v)),3.);
 float band=smoothstep(.31,.47,reflected.y+.14*reflected.x);
 float strip=pow(max(0.,1.-abs(.33*reflected.x+.8*reflected.y-.23)*2.),8.);
 float tooth=sin(dot(localPlate,vec3(1100.,5700.,1600.)));
 float aa=1.-smoothstep(.0001,.003,length(fwidth(localPlate)));
 outgoingLight+=diffuseColor.rgb*(.065+band*.143+aa*tooth*.021);
 outgoingLight+=vec3(.095,.216,.155)*(strip*.46+rim*.57)*clamp(diffuseColor.g*5.,0.,1.);
 if(vColor.g>.90 || vColor.r>.91)outgoingLight+=diffuseColor.rgb*.87;
 #include <opaque_fragment>`,
    )
}

// Linear stations define the underlying fit. Curved panel borders, bevels,
// and thickness are applied on top. Local x points outboard on either arm.
function sample(rows, x) {
  let i = 1
  while (i < rows.length - 1 && rows[i][0] < x) i++
  const a = rows[i - 1],
    b = rows[i],
    u = unit((x - a[0]) / (b[0] - a[0]))
  return a.slice(1).map((n, j) => mix(n, b[j + 1], u))
}
function frames(start, end, s) {
  const y = joints[end].clone().sub(joints[start]).normalize()
  const x = new V(-y.y, y.x, 0).normalize()
  const z = y.clone().cross(x)
  x.multiplyScalar(s)
  return (w, h, d) => x.clone().multiplyScalar(w).addScaledVector(y, h).addScaledVector(z, d)
}
function builder(bone, detail) {
  const pos = [],
    rgb = [],
    indices = []
  const origin = joints[bone]
  function vertex(p, color, mul = 1) {
    pos.push(p.x * 0.001, p.y * 0.001, p.z * 0.001)
    const c = tint[color]
    rgb.push(c.r * mul, c.g * mul, c.b * mul)
  }
  function quad(i, j, k, l) {
    indices.push(i, j, k, i, k, l)
  }
  // Tessellate each rolled metal plate with separate side walls and a
  // polished outer lip. Extra samples at the borders control bevel width.
  function plate(surface, col = 'jade', nx = 10, ny = 6, bevel = 5, outline = 'groove') {
    nx = detail ? nx : max(3, Math.ceil(nx * 0.56))
    ny = detail ? ny : max(2, Math.ceil(ny * 0.57))
    const grid = (n) =>
      detail
        ? [
            0,
            0.018,
            0.045,
            ...Array.from({ length: n - 1 }, (_, i) => ((i + 1) / n) * 0.91 + 0.045),
            0.955,
            0.982,
            1,
          ]
        : [
            0,
            0.042,
            ...Array.from({ length: n - 1 }, (_, i) => ((i + 1) / n) * 0.91 + 0.045),
            0.958,
            1,
          ]
    const U = grid(nx),
      W = grid(ny)
    const start = pos.length / 3
    for (const [j, v] of W.entries())
      for (const [i, u] of U.entries()) {
        const f = min(i, j, U.length - i - 1, W.length - j - 1)
        const [p, normal] = surface(u, v)
        const height = f === 0 ? -bevel * 1.35 : detail && f === 1 ? -bevel * 0.22 : 0
        const paint =
          f === 0
            ? outline
            : detail && f === 1 && col !== 'obsidian' && col !== 'sole'
              ? 'pale'
              : col
        vertex(
          p.addScaledVector(normal, height),
          paint,
          (0.92 + 0.13 * cos(v * PI)) * (f === 1 ? 0.78 : 1),
        )
        const a = start + j * U.length + i
        if (i && j) quad(a - U.length - 1, a - U.length, a, a - 1)
      }
  }
  function line(path, r, tone, steps = 8) {
    const n = detail ? steps : max(3, steps >> 1)
    const start = pos.length / 3
    const coords = Array.from({ length: n + 1 }, (_, i) => path(i / n))
    for (let i = 0; i <= n; i++) {
      const [point, normal] = coords[i]
      const tangent = coords[min(i + 1, n)][0]
        .clone()
        .sub(coords[max(i - 1, 0)][0])
        .normalize()
      const across = tangent.cross(normal).normalize()
      const width = r * (0.28 + 0.72 * pow(max(0, sin((PI * i) / n)), 0.38))
      for (const side of [-1, 0, 1]) {
        vertex(
          point
            .clone()
            .addScaledVector(normal, side === 0 ? r * 0.6 + 1 : 0.45)
            .addScaledVector(across, width * side),
          tone,
          side === 0 ? 1 : 0.56,
        )
      }
      const a = start + i * 3
      if (i) {
        quad(a - 3, a - 2, a + 1, a)
        quad(a - 2, a - 1, a + 2, a + 1)
      }
    }
  }
  function finishMesh() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    return geo
  }
  return { plate, line, finishMesh, origin }
}

function core(node, name, detail) {
  const { plate, line, origin } = node
  const absPos = (x, y, z) => new V(x, y, z).sub(origin)
  // Transverse sections across stomach, thorax and back, measured in bind space.
  const trunk = [
    [1010, 192, 127, -92],
    [1100, 197, 147, -93],
    [1175, 182, 163, -78],
    [1230, 173, 166, -69],
    [1290, 163, 155, -86],
    [1350, 161, 163, -99],
    [1410, 187, 166, -109],
    [1470, 207, 177, -117],
    [1530, 208, 171, -117],
    [1590, 213, 147, -120],
    [1620, 209, 133, -92],
    [1660, 166, 106, -81],
    [1708, 91, 105, -49],
  ]
  const shell = (a, y, depth = 0) => {
    const [rx, fore, aft] = sample(trunk, y)
    const mid = (fore + aft) / 2,
      rz = (fore - aft) / 2
    // Flatten the central face while retaining a wrap into the latissimus.
    const oval = (t) => Math.sign(t) * pow(abs(t), 0.79)
    const x = rx * oval(sin(a)),
      z = mid + rz * oval(cos(a))
    const n = new V(sin(a), 0, cos(a)).normalize()
    return [absPos(x, y, z).addScaledVector(n, depth), n]
  }
  function band(center, arc, y0, y1, lift, c, bevel = 5) {
    const surface = (u, v) => {
      const d = u * 2 - 1,
        a = center + d * arc
      return shell(a, mix(y0(d), y1(d), v), lift(u, v))
    }
    plate(surface, c, 18, 4, bevel)
    return surface
  }
  if (name === 'spine_03') {
    // A pair of vaulted pectorals with narrow, inset sternum and deeply
    // relieved clavicle flanges. Each curves around to the front of the armpit.
    for (const s of [-1, 1]) {
      const pectoral = (u, v) => {
        const top = 1599 + 28 * sin(u * PI * 0.86) - 51 * pow(u, 3)
        const base = 1424 - 10 * sin(PI * u) + 58 * pow(u, 3)
        const y = mix(top, base, v)
        const a = s * mix(0.055 + 0.035 * (1 - v), 1.185 - 0.168 * sq((v - 0.48) * 2), u)
        const [p, n] = shell(a, y, 19 + 12 * sin(PI * u) * sin(PI * v))
        p.z += u * 20 + 9 * sin(u * PI)
        return [p, n]
      }
      plate(pectoral, 'lacquer', 16, 11, 8)
      // Folded shoulder yoke, undercut carbon strip, inset machining.
      const yoke = (u, v) => {
        const a = s * (0.057 + 1.1 * u)
        const y =
          1611 + 35 * sin(u * PI * 0.86) - 49 * pow(u, 3) + (33 + 12 * sin(u * PI)) * (1 - v)
        const [p, n] = shell(a, y, 16 + 6 * sin(v * PI))
        p.z += u * 20 + 12 * sin(PI * u)
        return [p, n]
      }
      plate(yoke, 'dark', 13, 4, 4)
      line((t) => yoke(0.12 + t * 0.8, 0.7), 2.1, 'pale')
      const trapezius = (u, v) => {
        const [p, n] = shell(
          s * (0.51 + 2.04 * u),
          1618 + 30 * (1 - v) + 20 * sin(PI * u),
          7 + 11 * sin(v * PI),
        )
        return [p, n]
      }
      plate(trapezius, 'dark', 14, 4, 5)
      for (let j = 0; j < 3; j++) line((t) => trapezius(0.25 + 0.15 * j, 0.2 + t * 0.6), 2, 'pale')
      const chine = (u, v) => {
        const [p, n] = pectoral(0.085 + u * 0.83, 0.849 + 0.174 * v - 0.22 * sq(u))
        return [p.addScaledVector(n, 1 + 5 * sin(PI * v)), n]
      }
      plate(chine, 'dark', 12, 2, 3)
      line((t) => chine(0.11 + t * 0.68, 0.29), 1.32, 'pale')

      if (detail) {
        line((t) => pectoral(0.12 + 0.72 * t, 0.105 - 0.025 * sin(t * PI)), 1.45, 'dark', 11)
        for (let j = 0; j < 3; j++)
          line(
            (t) => pectoral(0.74 + 0.047 * j + 0.044 * t, 0.67 - 0.15 * t - 0.045 * j),
            3.25,
            'groove',
          )
      }
      // Ventilated back plates flank the central articulated spine.
      const scapula = (u, v) => {
        const a = PI + s * (0.152 + u * (1.07 - 0.25 * sq(2 * v - 1)))
        const y = mix(1653 - 46 * u, 1395 + 79 * u, v)
        return shell(a, y, 12 + 22 * sin(PI * u) * sin(PI * v))
      }
      plate(scapula, 'jade', 12, 10, 7)
      for (let j = 0; j < 4; j++)
        line((t) => scapula(0.21 + t * 0.49, 0.24 + 0.096 * j + 0.15 * t), 3.4, 'groove')
      line((t) => scapula(0.1 + t * 0.77, 0.74 + 0.048 * t), 1.9, 'pale')
      line((t) => scapula(0.21 + t * 0.49, 0.255 + 0.15 * t), 1.6, 'lime')
      for (let j = 0; j < 3; j++) {
        const rib = (u, v) =>
          shell(
            s * (1.063 + 1.06 * u),
            1449 - j * 51 + 24 * sin(PI * u) + 13 * u - 45 * v,
            11 + 6 * sin(v * PI),
          )
        plate(rib, j % 2 ? 'dark' : 'jade', 8, 3, 4)
      }
    }
    for (let j = 0; j < 6; j++) {
      band(
        PI,
        0.147,
        (d) => 1643 - 44 * j - 5 * abs(d),
        (d) => 1601 - 44 * j - 9 * abs(d),
        (u, v) => 17 + 6 * sin(PI * u),
        'dark',
        5,
      )
    }
    // Collar and a recessed status light above the breastplate.
    band(
      0,
      0.128,
      (d) => 1634 - 5 * abs(d),
      (d) => 1420 + 24 * abs(d),
      (u, v) => 26 + 10 * sin(u * PI),
      'dark',
    )
    band(
      0,
      0.055,
      (d) => 1617 - 13 * abs(d),
      (d) => 1524 + 17 * abs(d),
      (u, v) => 38 + 3 * sin(u * PI),
      'groove',
      3,
    )
    line((t) => shell(0, 1593 - 47 * t, 42), 4.7, 'lime')
    line((t) => shell(0, 1587 - 35 * t, 45), 2, 'pale')
    for (const side of [-1, 1]) {
      const gorget = (u, v) => {
        const a = side * (0.03 + 3.09 * u),
          h = 1629 + 79 * v - 16 * sin(PI * u)
        const n = new V(sin(a), 0, cos(a))
        return [absPos((148 - v * 45) * sin(a), h, 19 + (108 - v * 13) * cos(a)), n]
      }
      plate(gorget, 'jade', 17, 4, 5)
      line((t) => gorget(0.09 + t * 0.82, 0.81), 2.8, 'dark')
    }
  }
  // Independently articulated lames cover flexion of each abdominal joint.
  for (let j = 0; j < 5; j++) {
    if (name !== ['spine_03', 'spine_03', 'spine_02', 'spine_01', 'spine_01'][j]) continue
    const center = 1416 - j * 58
    const height = (d) => center + 22 * abs(d) - 17 * sin(PI * abs(d))
    const panel = band(
      0,
      1.05,
      (d) => height(d),
      (d) => height(d) - 54,
      (u, v) => 12 + 9 * sin(PI * v) + 6 * cos((u - 0.5) * PI * 2),
      j % 2 ? 'jade' : 'lacquer',
    )
    line((t) => panel(0.085 + 0.83 * t, 0.82), 1.8, 'dark', 14)
    if (detail)
      for (const s of [-1, 1])
        line((t) => panel(0.5 + s * (0.279 + t * 0.086), 0.33 + t * 0.26), 2, 'groove')
    if (detail) line((t) => panel(0.085 + 0.83 * t, 0.87), 1, 'pale', 14)
    for (const s of [-1, 1]) {
      const flank = (u, v) =>
        shell(s * (0.98 + 1.37 * u), center + 14 + 14 * sin(PI * u) - 52 * v, 8 + 6 * sin(v * PI))
      plate(flank, 'dark', 9, 3, 4)
    }
    band(
      PI,
      0.78,
      (d) => center + 6 + 20 * abs(d),
      (d) => center - 47 + 15 * abs(d),
      (u, v) => 11 + 4 * sin(v * PI),
      'jade',
    )
  }
  if (name === 'pelvis') {
    for (const s of [-1, 1]) {
      plate(
        (u, v) => shell(s * (0.012 + u * 3.125), 1167 - v * 64 - 23 * cos(u * PI * 2), 16),
        'sole',
        21,
        4,
        4,
      )
      for (let j = 0; j < 4; j++) {
        const link = (u, v) =>
          shell(
            s * (0.34 + j * 0.68 + u * 0.61),
            1166 - 57 * v - 19 * cos(0.68 + 1.35 * j + u * 1.21),
            25 + 5 * sin(PI * u),
          )
        plate(link, j === 1 ? 'dark' : 'groove', 7, 3, 4)
        if (detail) line((t) => link(0.17 + 0.66 * t, 0.37), 2.5, 'grey')
      }
    }
    const buckle = band(
      0,
      0.31,
      (d) => 1154 - 11 * abs(d),
      (d) => 1065 + 22 * abs(d),
      (u, v) => 27 + 7 * sin(PI * u),
      'jade',
      7,
    )
    for (const s of [-1, 1]) {
      line((t) => buckle(0.5 + 0.36 * s * t, 0.65 - 0.35 * t), 4, 'pale')
      line((t) => buckle(0.5 + 0.26 * s * t, 0.75 - 0.21 * t), 1.38, 'lime')
    }
  }
}

// Fit the limb bracers to each joint along its own bind axis, rather than
// drawing them around the world vertical. Stations list length, width,
// depth and the two offsets of the elliptical section at that distance.
const profiles = {
  upperarm: [
    [-68, 19, 28, 5, 2],
    [-51, 59, 66, 7, 1],
    [-23, 77, 90, 6, 0],
    [6, 90, 101, 5, 0],
    [35, 90, 101, 0, 1],
    [78, 78, 90, -7, -2],
    [111, 70, 77, -7, -3],
    [147, 64, 74, -5, 0],
    [180, 62, 72, -6, 1],
    [214, 59, 64, -5, 6],
    [250, 54, 60, -4, 10],
    [285, 47, 59, -3, 14],
  ],
  lowerarm: [
    [12, 50, 55, -4, 6],
    [56, 57, 56, -5, 4],
    [102, 53, 53, -5, 0],
    [153, 46, 46, -3, -1],
    [209, 38, 42, 0, -1],
    [248, 34, 40, 1, 0],
    [279, 33, 38, 2, 4],
    [306, 34, 42, 2, 6],
  ],
  thigh: [
    [34, 99, 113, -14, 25],
    [79, 104, 111, -22, 30],
    [142, 108, 108, -21, 38],
    [202, 109, 109, -22, 44],
    [252, 104, 110, -20, 41],
    [302, 92, 104, -16, 35],
    [351, 82, 93, -18, 28],
    [396, 74, 85, -15, 15],
    [428, 71, 81, -15, 3],
    [470, 70, 85, -10, 1],
  ],
  calf: [
    [-70, 62, 67, -7, 0],
    [-25, 71, 79, -5, 0],
    [24, 67, 76, 0, -12],
    [69, 64, 83, 4, -23],
    [115, 65, 80, 9, -30],
    [173, 72, 78, 12, -31],
    [220, 71, 73, 13, -30],
    [276, 63, 61, 13, -27],
    [331, 54, 54, 13, -16],
    [395, 43, 49, 12, -9],
    [456, 40, 54, 6, -1],
    [490, 42, 53, 4, 11],
  ],
}
function limb(node, bone, child, kind, s, detail) {
  const { plate, line } = node
  const local = frames(bone, child, s)
  const shell = (angle, h, lift = 0) => {
    const [w, d, x, z] = sample(profiles[kind], h)
    const u = sin(angle),
      v = cos(angle)
    const N = local(u, 0, v).normalize()
    return [local(x + w * u, h, z + d * v).addScaledVector(N, lift), N]
  }
  // The same rolling profile shapes each asymmetric vambrace, ridge,
  // turbine-side plate and tasset with a different cut at its edges.
  function guard(a, arc, upper, lower, raise, col = 'jade', bevel = 4, nx = 10, ny = 5) {
    const surface = (u, v) => {
      const d = 2 * u - 1
      const ang = a + d * (typeof arc === 'function' ? arc(v, d) : arc)
      const depth = typeof raise === 'function' ? raise(u, v) : raise
      const start = typeof upper === 'function' ? upper(d) : upper
      const end = typeof lower === 'function' ? lower(d) : lower
      return shell(ang, mix(start, end, v), depth)
    }
    plate(surface, col, nx, ny, bevel)
    return surface
  }
  function etch(panel, v, r, c) {
    line((t) => panel(0.08 + 0.84 * t, v), r, c, 10)
  }
  if (kind === 'upperarm') {
    // Flared shoulder carapace, with split lower lames. A raised outer
    // ridge catches the rim light on the approach and during barrel rolls.
    const cap = guard(
      1.55,
      (v) => 2.19 - 0.27 * v,
      (d) => -65 + sq(d) * 38,
      (d) => 103 - 34 * sq(d) - 15 * d,
      (u, v) => 13 + 24 * sin(PI * u) * pow(sin(PI * v), 0.9),
      'lacquer',
      8,
      20,
      11,
    )
    etch(cap, 0.845, 3.1, 'dark')
    etch(cap, 0.887, 1.28, 'pale')
    const shellCap = (u, v) => {
      const [p, n] = cap(0.27 + u * 0.46, 0.27 + 0.41 * v - 0.095 * sin(u * PI))
      return [p.addScaledVector(n, 3 + 7 * sin(u * PI) * sin(v * PI)), n]
    }
    plate(shellCap, 'jade', 8, 5, 3)
    line((t) => shellCap(0.12 + 0.76 * t, 0.67), 2, 'pale')
    line((t) => shellCap(0.2 + 0.6 * t, 0.52), 2, 'dark')
    guard(
      1.55,
      (v) => 1.64 - 0.56 * v,
      (d) => 83 - 16 * sq(d),
      (d) => 132 - 24 * d * d,
      (u, v) => 9 + 6 * sin(PI * v),
      'jade',
      4,
    )
    if (detail) {
      line((t) => shellCap(0.47, 0.13 + t * 0.23), 3, 'groove')
      line((t) => shellCap(0.5, 0.13 + t * 0.23), 2, 'lime')
      line((t) => shellCap(0.53, 0.13 + t * 0.23), 3, 'groove')
      for (let i = 0; i < 2; i++) line((t) => cap(0.24 + 0.05 * i, 0.45 + 0.16 * t), 2.6, 'groove')
    }
    const bicep = guard(
      0.04,
      (v) => 1.42 - 0.28 * v,
      (d) => 90 + 21 * abs(d),
      (d) => 229 + 17 * abs(d),
      (u, v) => 6 + 9 * sin(PI * u) * sin(PI * v),
      'jade',
    )
    for (let i = 0; i < 3; i++) {
      guard(
        2.56,
        1.31,
        (d) => 116 + 41 * i - 14 * d,
        (d) => 155 + 41 * i - 14 * d,
        (u, v) => 9 + 3 * sin(PI * v),
        i % 2 ? 'jade' : 'dark',
        3,
      )
    }
    if (detail) {
      etch(bicep, 0.79, 1.6, 'dark')
      for (let j = 0; j < 3; j++)
        line((t) => bicep(0.12 + t * 0.57, 0.38 + j * 0.13 - 0.13 * t), 2.2, 'groove')
    }
  }
  if (kind === 'lowerarm') {
    const dorsal = guard(
      1.67,
      (v) => 1.24 + 0.22 * sin(v * PI),
      (d) => -25 + 67 * abs(d),
      (d) => 282 - 37 * abs(d),
      (u, v) => 12 + 13 * sin(u * PI) * (0.9 - 0.6 * v),
      'jade',
      5,
      12,
      10,
    )
    for (let i = 0; i < 5; i++) {
      const rib = guard(
        -0.88,
        1.27,
        (d) => 44 + 43 * i + 19 * abs(d),
        (d) => 84 + 43 * i + 19 * abs(d),
        (u, v) => 5 + 4 * sin(v * PI),
        i % 2 ? 'dark' : 'jade',
        3,
      )
      if (detail) etch(rib, 0.79, 1, 'groove')
    }
    for (const off of [0, PI]) guard(off, 1.565, 264, 298, 8, 'groove', 3)
    line((t) => dorsal(0.22 + 0.09 * t, 0.25 + 0.56 * t), 2.8, 'pale')
    line((t) => dorsal(0.78 - 0.09 * t, 0.25 + 0.56 * t), 2.8, 'pale')
    line((t) => dorsal(0.5, 0.19 + 0.62 * t), 6, 'groove')
    line(
      (t) => {
        const [p, n] = dorsal(0.5, 0.39 + 0.22 * t)
        return [p.addScaledVector(n, 5), n]
      },
      2,
      'lime',
    )
    // Two swept vanes rise from the outer forearm.
    for (const angle of [1.18, 2.08]) {
      const wing = (u, v) => {
        const h = mix(181 + 8 * u, 18 - 58 * u, v)
        const depth = 15 + u * pow(v, 1.45) * 58
        return shell(angle + 0.18 * (1 - u), h, depth)
      }
      plate(wing, 'dark', 4, 8, 4)
      line((t) => wing(0.97, 0.17 + t * 0.83), 1.8, 'pale')
    }
  }
  if (kind === 'thigh') {
    // The oversized hip seam is left clear to accommodate deep flight poses.
    const thigh = guard(
      0.18,
      (v) => 1.18 - 0.28 * v,
      (d) => 96 - 23 * d + 34 * sq(d),
      (d) => 416 - 43 * abs(d),
      (u, v) => 7 + 10 * sin(PI * v) * sin(PI * u),
      'jade',
      6,
      13,
      10,
    )
    for (let i = 0; i < 4; i++) {
      const lame = guard(
        2.68,
        1.285,
        (d) => 98 + 75 * i - 24 * d,
        (d) => 169 + 75 * i - 24 * d,
        (u, v) => 5 + 6 * sin(PI * v),
        'dark',
        4,
      )
      if (detail) etch(lame, 0.78, 1.4, 'groove')
    }
    const tasset = guard(
      1.49,
      (v) => 0.69 - 0.26 * v,
      (d) => 64 + 34 * sq(d),
      (d) => 351 - 84 * sq(d),
      (u, v) => 15 + 11 * sin(PI * u) * sin(PI * v),
      'lacquer',
      6,
    )
    line((t) => tasset(0.49, 0.11 + 0.74 * t), 4.6, 'dark')
    line((t) => tasset(0.55, 0.15 + 0.62 * t), 1.7, 'pale')
    guard(
      0.6,
      1.35,
      (d) => 371 + 52 * abs(d),
      (d) => 417 + 30 * abs(d),
      4,
      'dark',
      3,
    )
    if (detail)
      for (let j = 0; j < 3; j++)
        line((t) => thigh(0.08 + 0.61 * t, 0.11 + j * 0.094 + 0.13 * t), 2.2, 'dark')
    // Reinforcement following the quadriceps into the knee joint.
    for (const x of [0.25, 0.82])
      line((t) => thigh(x + (0.5 - x) * t * 0.44, 0.47 + t * 0.4), 1.45, 'pale')
  }
  if (kind === 'calf') {
    const knee = guard(
      0.02,
      (v) => 1.41 - 0.37 * abs(2 * v - 1),
      (d) => -70 + 41 * abs(d),
      (d) => 112 - 73 * abs(d),
      (u, v) => 15 + 16 * sin(PI * v) * sin(PI * u),
      'lacquer',
      7,
      11,
      9,
    )
    etch(knee, 0.21, 2, 'dark')
    line((t) => knee(0.5, 0.14 + t * 0.69), 2.1, 'pale')
    const greave = guard(
      0.067,
      (v) => 1.38 - 0.3 * v,
      (d) => 126 - 58 * abs(d),
      (d) => 484 - 45 * abs(d),
      (u, v) => 6 + 20 * pow(sin(PI * u), 4) * (1 - 0.49 * v),
      'jade',
      6,
      11,
      11,
    )
    const center = guard(
      0.052,
      (v) => 0.46 - 0.34 * v,
      (d) => 116 + 28 * abs(d),
      (d) => 451 - 89 * abs(d),
      (u, v) => 27 - 5 * v + 6 * sin(PI * u),
      'lacquer',
      4,
      5,
      10,
    )
    line((t) => center(0.5, 0.13 + 0.77 * t), 2.6, 'edge')
    for (let i = 0; i < 5; i++)
      guard(
        PI,
        1.65,
        (d) => 68 + 75 * i + 20 * abs(d),
        (d) => 140 + 75 * i + 20 * abs(d),
        (u, v) => 5 + 6 * sin(v * PI),
        i % 2 ? 'dark' : 'jade',
        3,
        11,
        3,
      )
    for (let i = 0; i < 3; i++)
      line((t) => greave(0.73 + 0.18 * t, 0.21 + i * 0.069 - 0.09 * t), 2.5, 'dark')
    for (const off of [0, PI]) guard(off, 1.565, 435, 479, 9, 'groove', 3)
  }
}
function glove(node, s) {
  const { plate, line } = node
  const forward = new V(0.432 * s, -0.471, 0.769)
  const normal = new V(0.747 * s, 0.664, -0.013)
  const across = forward.clone().cross(normal).multiplyScalar(s).normalize()
  const hand = (u, v) => {
    const d = 2 * u - 1
    const z = mix(4 + 10 * abs(d), 118 - 15 * abs(d), v)
    const n = normal
      .clone()
      .addScaledVector(across, d * 0.64)
      .normalize()
    const p = forward
      .clone()
      .multiplyScalar(z)
      .addScaledVector(across, (32 + 13 * v) * d)
      .addScaledVector(normal, 33 - 8 * v - 12 * sq(d))
    return [p, n]
  }
  plate(hand, 'dark', 8, 6, 4)
  for (let i = 0; i < 4; i++) line((t) => hand(0.17 + i * 0.22, 0.31 + t * 0.47), 2.1, 'pale')
}
function boot(node, s) {
  const { plate, line } = node
  // Asymmetric armored last. The sole and vamp clear the game mesh's toes.
  const outline = [
    [-71, 31, 18, 0],
    [-42, 47, 57, 3],
    [21, 56, 66, 4],
    [73, 59, 35, 8],
    [131, 63, -3, 7],
    [177, 62, -20, 6],
    [214, 54, -29, -3],
    [240, 36, -42, -7],
    [247, 17, -49, -8],
  ]
  const shoe = (a, z, lift) => {
    const [w, h, off] = sample(outline, z),
      base = -85
    const uv = (t) => Math.sign(t) * pow(abs(t), 0.54),
      n = new V(s * sin(a), cos(a), 0)
    const p = new V(s * (off + w * uv(sin(a))), (base + h) * 0.5 + (h - base) * 0.5 * uv(cos(a)), z)
    return [p.addScaledVector(n, lift), n]
  }
  for (const center of [0, PI]) {
    plate(
      (u, v) => shoe(center + (u - 0.5) * PI, mix(-68, 246, v), 2),
      center ? 'sole' : 'dark',
      13,
      13,
      3,
    )
  }
  for (let i = 0; i < 3; i++) {
    const vamp = (u, v) =>
      shoe((u - 0.5) * 2.76, 55 + 53 * i + 53 * v + 12 * sin(PI * u), 7 + sin(PI * v) * 3)
    plate(vamp, i === 2 ? 'lacquer' : 'jade', 12, 4, 4)
  }
  plate((u, v) => shoe((u - 0.5) * 3.44, 207 + v * 40, 9), 'jade', 11, 5, 4)
  for (const d of [-1, 1]) line((t) => shoe(d * 1.56, 27 + 195 * t, 4), 2.8, 'pale')
  for (const d of [-1, 1]) {
    const z = d === 1 ? 246 : -67
    const cap = (u, v) => {
      const [p] = shoe(u * 2 * PI, z, 2)
      p.lerp(new V(0, d === 1 ? -62 : -32, z + 14 * d), v)
      return [p, new V(0, 0, d)]
    }
    plate(cap, d === 1 ? 'dark' : 'sole', 18, 3, 2)
  }
  plate(
    (u, v) => [
      new V(s * (-6 + 41 * (u * 2 - 1)), -43 - 41 * v, 237 + 7 * sin(u * PI)),
      new V(0, 0, 1),
    ],
    'sole',
    9,
    2,
    3,
  )
}
function build(detail) {
  const parts = []
  function create(name, generate) {
    const node = builder(name, detail)
    generate(node)
    const geometry = node.finishMesh()
    if (geometry.attributes.position.count) parts.push([name, geometry])
  }
  for (const name of ['pelvis', 'spine_01', 'spine_02', 'spine_03'])
    create(name, (node) => core(node, name, detail))
  for (const s of [-1, 1]) {
    const suffix = s > 0 ? '_l' : '_r'
    for (const [a, b] of [
      ['upperarm', 'lowerarm'],
      ['lowerarm', 'hand'],
      ['thigh', 'calf'],
      ['calf', 'foot'],
    ]) {
      create(a + suffix, (node) => limb(node, a + suffix, b + suffix, a, s, detail))
    }
    create('foot' + suffix, (node) => boot(node, s))
    create('hand' + suffix, (node) => glove(node, s))
  }
  return parts
}
export function equipArmor(bones, detail) {
  if (!db.has(detail)) db.set(detail, build(detail))
  for (const [name, geometry] of db.get(detail)) {
    const item = new T.Mesh(geometry, finish)
    item.name = 'Goblin | armor | ' + name
    bones[name].add(item)
  }
}
