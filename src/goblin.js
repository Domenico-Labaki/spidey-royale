import { equipArmor } from './goblinArmor.js'
// All sculpt coordinates are in millimetres, in local anatomical space.
// Lofted shells and curved overlapping armor panels share a small group
// of vertex-tinted materials, batched once and instanced across fighters.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const { sin, cos, PI, sqrt, pow, abs, max, min } = Math
const clamp = (x) => max(0, min(1, x))
const V = T.Vector3
const shared = new Map()
const metals = [
  new T.MeshStandardMaterial({
    roughness: 0.32,
    metalness: 0.52,
    vertexColors: true,
    side: T.DoubleSide,
  }),
  new T.MeshStandardMaterial({
    roughness: 0.53,
    metalness: 0.17,
    vertexColors: true,
    side: T.DoubleSide,
  }),
  new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
]
const leaf = 0x238654,
  ridge = 0x5aa878,
  jade = 0x0d583d,
  deep = 0x093128,
  gun = 0x222138,
  carbon = 0x100f22,
  alloy = 0xa7afc7,
  blade = 0xdde8fc,
  amethyst = 0x64439f
function section(detail) {
  const parts = [[], [], []]
  function add(g, col, m = 0) {
    g.deleteAttribute('uv')
    if (!g.attributes.normal) g.computeVertexNormals()
    if (!g.index)
      g.setIndex(
        Array.from({ length: g.attributes.position.count }, (_, i) => i),
      )
    if (!g.attributes.color) {
      const c = new T.Color(col),
        arr = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < arr.length; i += 3) c.toArray(arr, i)
      g.setAttribute('color', new T.BufferAttribute(arr, 3))
    }
    parts[m].push(g)
  }
  // Parametric surfaces can vary in both curvature and pigmentation.
  function fabric(n, h, point, col, m = 0, loop = false) {
    const g = new T.BufferGeometry(),
      pos = [],
      indices = [],
      colors = []
    const w = loop ? n : n + 1
    for (let j = 0; j <= h; j++)
      for (let i = 0; i < w; i++) {
        const u = i / n,
          v = j / h
        pos.push(...point(u, v))
        const c = typeof col === 'function' ? col(u, v) : col
        colors.push(...(c.isColor ? c : new T.Color(c)).toArray())
        if (j) {
          const a = (j - 1) * w + i,
            b = (j - 1) * w + ((i + 1) % w)
          if (i < n) indices.push(a, b, b + w, a, b + w, a + w)
        }
      }
    g.setIndex(indices)
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    add(g, 0, m)
  }
  function seam(points, r, col, m = 0) {
    const path = new T.CatmullRomCurve3(points.map((p) => new V(...p)))
    add(
      new T.TubeGeometry(
        path,
        max(3, (detail && points.length < 9 ? 3 : 1) * (points.length - 1)),
        r,
        detail ? 6 : 4,
        false,
      ),
      col,
      m,
    )
  }
  // A fluted ridge or blade interpolated between control-point rows.
  function panel(rows, col, bulge = 0, m = 0) {
    const left = new T.CatmullRomCurve3(rows.map((r) => new V(...r[0])))
    const right = new T.CatmullRomCurve3(rows.map((r) => new V(...r[1])))
    fabric(
      detail ? 6 : 3,
      (rows.length - 1) * (detail ? 4 : 2),
      (u, v) => {
        const p = left.getPoint(v).lerp(right.getPoint(v), u)
        p.z += sin(u * PI) * bulge
        return p.toArray()
      },
      col,
      m,
    )
  }
  function finish() {
    const group = new T.Group()
    group.scale.setScalar(0.001)
    for (let i = 0; i < parts.length; i++)
      if (parts[i].length)
        group.add(new T.Mesh(mergeGeometries(parts[i]), metals[i]))
    return group
  }
  return { fabric, add, seam, panel, finish }
}
function helmet(detail) {
  const { fabric, seam, panel, finish } = section(detail)
  // Height, half-width, front and back extents. The forehead sweeps
  // backwards continuously into the fluted, hooked dorsal crest.
  const profile = [
    [-117, 1, 73, 70],
    [-111, 31, 110, 30],
    [-98, 52, 129, -25],
    [-85, 64, 132, -57],
    [-69, 74, 130, -78],
    [-41, 82, 128, -96],
    [-18, 92, 132, -103],
    [4, 96, 137, -110],
    [26, 101, 136, -116],
    [52, 103, 136, -118],
    [72, 104, 138, -120],
    [92, 101, 137, -123],
    [111, 96, 128, -126],
    [137, 87, 112, -134],
    [162, 79, 91, -148],
    [182, 66, 66, -166],
    [205, 52, 30, -184],
    [227, 37, -39, -201],
    [244, 20, -127, -222],
    [254, 1, -239, -239],
  ]
  function row(y) {
    let i = 1
    while (i < profile.length - 1 && y > profile[i][0]) i++
    const a = profile[i - 1],
      b = profile[i],
      t = clamp((y - a[0]) / (b[0] - a[0]))
    return [
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      a[3] + (b[3] - a[3]) * t,
    ]
  }
  function pt(x, y, d = 0) {
    const [w, f, b] = row(y)
    return [
      x,
      y,
      (f + b) / 2 + ((f - b) / 2) * sqrt(max(0, 1 - (x / w) ** 2)) + d,
    ]
  }
  fabric(
    detail ? 72 : 36,
    detail ? 72 : 38,
    (u, v) => {
      const y = -117 + 371 * v,
        [w, f, b] = row(y),
        a = u * 2 * PI
      const ridgeDepth = clamp((y - 76) / 90) * pow(sin(PI * v), 0.4)
      return [
        w * sin(a),
        y + 2 * sin(a * 6) * ridgeDepth,
        (f + b) / 2 + (cos(a) * (f - b)) / 2 + cos(a * 12) * ridgeDepth * 4,
      ]
    },
    (u, v) =>
      new T.Color(leaf).multiplyScalar(
        0.55 + 0.36 * cos(2 * PI * u) + 0.075 * cos(14 * PI * u),
      ),
  )
  const snarl = (u) => [u * 57, -40 + 21 * pow(u, 1.8), -81 + 54 * pow(u, 2.6)]
  for (const s of [-1, 1]) {
    const f = (x, y, d) => pt(s * x, y, d)
    const strip = (rows, c, depth = 0, m = 0) =>
      panel(
        rows.map(([l, r]) => [f(...l), f(...r)]),
        c,
        depth,
        m,
      )
    const line = (rows, r, c, m = 0) =>
      seam(
        rows.map((p) => f(...p)),
        r,
        c,
        m,
      )
    // Orbital recess and amber lens follow the curvature of the mask.
    const lid = (pad, u, v) => {
      const x = 8 + 66 * u + pad * (u - 0.5) * 2
      const mid = 14 + 32 * u - 2 * sin(PI * u)
      const span = (15.7 + pad) * pow(max(0.00001, sin(PI * u)), 0.62)
      return f(
        x,
        mid + span * (2 * v - 1),
        pad > 0 ? 5 : 7 + 10 * sin(PI * u) * sin(PI * v),
      )
    }
    fabric(
      detail ? 28 : 12,
      detail ? 12 : 6,
      (u, v) => lid(7, u, v),
      0x061813,
      1,
    )
    fabric(
      detail ? 28 : 12,
      detail ? 12 : 6,
      (u, v) => lid(0, u, v),
      (u, v) => {
        const core = sin(PI * u) * sin(PI * v)
        return new T.Color(0xca4a00).lerp(
          new T.Color(0xffea54),
          core * 0.85 + v * 0.15,
        )
      },
      2,
    )
    if (detail) {
      const curve = (v) =>
        Array.from({ length: 18 }, (_, i) => lid(0, i / 17, v))
      seam(curve(0.96), 1.1, 0xffc657, 2)
      seam(curve(0.09), 0.87, 0xf68a00, 2)
      seam(curve(0.78).slice(4, 11), 1.1, 0xffffc7, 2)
    }
    // Overhanging brow, brow shadow, sunken cheek and mandible.
    strip(
      [
        [
          [1, 15, 15],
          [2, 40, 17],
        ],
        [
          [24, 39, 16],
          [25, 67, 13],
        ],
        [
          [53, 62, 14],
          [61, 80, 10],
        ],
        [
          [84, 71, 8],
          [94, 91, 4],
        ],
        [
          [98, 87, 1],
          [97, 89, 1],
        ],
      ],
      jade,
      7,
    )
    line(
      [
        [1, 20, 20],
        [25, 46, 20],
        [55, 66, 16],
        [88, 79, 10],
        [97, 90, 3],
      ],
      2.4,
      ridge,
    )
    strip(
      [
        [
          [8, 7, 9],
          [13, -6, 13],
        ],
        [
          [39, 5, 16],
          [32, -21, 9],
        ],
        [
          [75, 22, 12],
          [69, -23, 6],
        ],
        [
          [91, 36, 4],
          [88, 1, 2],
        ],
      ],
      leaf,
      5,
    )
    line(
      [
        [14, -7, 14],
        [34, -21, 12],
        [67, -24, 7],
        [84, -3, 6],
      ],
      1.75,
      deep,
    )
    strip(
      [
        [
          [60, -15, 14],
          [81, -9, 5],
        ],
        [
          [51, -62, 13],
          [73, -47, 7],
        ],
        [
          [30, -94, 14],
          [56, -83, 8],
        ],
        [
          [7, -106, 5],
          [13, -109, 5],
        ],
      ],
      jade,
      7,
    )
    line(
      [
        [65, -22, 14],
        [55, -57, 20],
        [28, -98, 13],
        [9, -107, 9],
      ],
      2.1,
      ridge,
    )
    strip(
      [
        [
          [1, -85, 8],
          [23, -81, 12],
        ],
        [
          [1, -98, 12],
          [28, -100, 12],
        ],
        [
          [1, -112, 1],
          [6, -111, 5],
        ],
      ],
      leaf,
      6,
    )
    // Swept ear fins with a separate inlaid plate and bright leading edge.
    const mir = (rows) => rows.map(([x, y, z]) => [s * x, y, z])
    const ear = (a, b, c, thick) =>
      panel(
        mir(a).map((p, i) => [p, mir(b)[i]]),
        c,
        thick,
      )
    ear(
      [
        [89, -20, 14],
        [108, 16, 21],
        [126, 74, -26],
        [148, 141, -95],
        [156, 170, -137],
      ],
      [
        [90, -20, -51],
        [97, 20, -84],
        [104, 67, -95],
        [139, 135, -117],
        [156, 170, -137],
      ],
      jade,
      14,
    )
    ear(
      [
        [89, -20, 17],
        [105, 31, 18],
        [117, 78, -1],
        [142, 141, -93],
        [156, 170, -137],
      ],
      [
        [89, -20, 16],
        [82, 27, 22],
        [92, 73, 5],
        [124, 124, -81],
        [156, 170, -137],
      ],
      leaf,
      11,
    )
    seam(
      mir([
        [104, 11, 25],
        [117, 60, 10],
        [126, 99, -25],
        [156, 170, -137],
      ]),
      2.7,
      ridge,
    )
    seam(
      mir([
        [97, -33, -10],
        [106, 10, 13],
        [119, 54, -16],
        [145, 139, -111],
      ]),
      3.3,
      deep,
    )
    // Swept temple inlay and trailing ridges visible to the chase camera.
    ear(
      [
        [87, 12, -3],
        [93, 20, -13],
        [113, 66, -36],
        [140, 128, -104],
        [156, 170, -137],
      ],
      [
        [87, 10, -51],
        [102, 28, -81],
        [111, 65, -97],
        [141, 133, -120],
        [156, 170, -137],
      ],
      deep,
      9,
    )
    ear(
      [
        [85, -23, -19],
        [102, 14, -22],
        [116, 62, -42],
        [139, 124, -103],
        [156, 170, -137],
      ],
      [
        [80, -41, 6],
        [90, 7, 48],
        [102, 68, 36],
        [126, 120, -66],
        [156, 170, -137],
      ],
      jade,
      8,
    )
    const aft = (angle, y, relief = 2) => {
      const [w, f, b] = row(y)
      return [
        s * (w + relief) * sin(angle),
        y,
        (f + b) * 0.5 - (0.5 * (f - b) + relief) * cos(angle),
      ]
    }
    seam(
      [
        [0.08, -76],
        [0.12, -27],
        [0.14, 61],
        [0.19, 128],
        [0.26, 182],
        [0.29, 220],
        [0.21, 244],
      ].map((v) => aft(...v)),
      2.8,
      deep,
    )
    seam(
      [
        [0.73, -55],
        [0.86, 4],
        [0.94, 56],
        [0.82, 119],
        [0.62, 176],
        [0.48, 216],
        [0.39, 243],
      ].map((v) => aft(...v)),
      2.2,
      jade,
    )
    for (let j = 0; j < 4; j++) {
      const arc = Array.from({ length: 12 }, (_, k) =>
        aft(0.17 + 0.071 * k, -43 + j * 18 + pow(k / 11, 1.4) * 26, 2.2),
      )
      seam(arc, 2.7, deep)
      if (detail)
        seam(
          arc.map(([x, y, z]) => [x, y + 3.7, z]),
          1.1,
          leaf,
        )
    }
    if (detail) {
      for (const angle of [1.47, 1.81, 2.14]) {
        const marks = Array.from({ length: 20 }, (_, k) =>
          aft(angle + 0.12 * sin(k * 0.28), 87 + k * 7.5, 1.7),
        )
        seam(marks, 1.45, jade)
        seam(
          marks.map(([x, y, z]) => [x, y + 1, z - 1]),
          0.64,
          leaf,
        )
      }
    }
    // Central forehead ridges and engraved seams.
    strip(
      [
        [
          [2, 35, 9],
          [3, 38, 9],
        ],
        [
          [1, 72, 14],
          [19, 82, 7],
        ],
        [
          [2, 140, 11],
          [28, 152, 8],
        ],
        [
          [0, 194, 11],
          [24, 191, 6],
        ],
        [
          [0, 230, 5],
          [3, 232, 5],
        ],
      ],
      leaf,
      3,
    )
    line(
      [
        [8, 42, 14],
        [19, 86, 11],
        [29, 153, 8],
        [24, 195, 8],
        [6, 230, 2],
      ],
      1.8,
      deep,
    )
    line(
      [
        [12, 54, 17],
        [17, 92, 13],
        [22, 162, 11],
        [17, 199, 11],
        [4, 227, 6],
      ],
      1.15,
      ridge,
    )
    if (detail)
      for (let i = 0; i < 3; i++)
        line(
          [
            [70, -18 - i * 6, 12],
            [76, -12 - i * 6, 12],
            [82, -6 - i * 6, 7],
          ],
          1.5,
          deep,
        )
    // Pointed nose running into the upper lip.
    strip(
      [
        [
          [0, 37, 16],
          [3, 38, 13],
        ],
        [
          [0, 4, 18],
          [11, 5, 15],
        ],
        [
          [0, -18, 36],
          [18, -19, 19],
        ],
        [
          [0, -30, 22],
          [18, -24, 10],
        ],
      ],
      jade,
      4,
    )
    line(
      [
        [4, -25, 27],
        [9, -20, 28],
        [17, -23, 19],
      ],
      2.2,
      deep,
    )
    fabric(
      detail ? 28 : 14,
      7,
      (u, v) => {
        const [x, top, bottom] = snarl(u)
        return f(x, bottom + (top - bottom) * v, 8)
      },
      0x060510,
      1,
    )
    for (const upper of [true, false]) {
      const gum = Array.from({ length: 18 }, (_, i) => {
        const [x, top, btm] = snarl(i / 17)
        return f(x, upper ? top : btm, 11)
      })
      seam(gum, 2.1, upper ? 0x112119 : 0x436859)
      for (let j = 0; j < 6; j++) {
        const [x, top, bottom] = snarl((j + 0.5) / 6)
        const y = upper ? top : bottom,
          len =
            (top - bottom) *
            ((upper ? 0.39 : 0.27) + (j === 3 || j === 4 ? 0.19 : 0.02))
        const t = upper ? -1 : 1
        panel(
          [
            [f(x - 4, y, 11), f(x + 4, y + 1, 11)],
            [
              f(x - 3, y + t * len * 0.35, 13),
              f(x + 3, y + t * len * 0.35, 13),
            ],
            [f(x - 1, y + t * len, 12), f(x - 0.9, y + t * len, 12)],
          ],
          0xd0ddba,
          2,
          1,
        )
      }
    }
  }
  return finish()
}
function bomb(detail) {
  const { fabric, seam, finish } = section(detail)
  // A recessed equatorial pressure seam and eight individually ribbed vanes.
  const shell = (a, y, extra = 0) => {
    const r =
      (69 + 4 * cos(8 * a)) * sqrt(max(0.0001, 1 - (y / 66) ** 2)) + extra
    return [r * sin(a), y, r * cos(a)]
  }
  fabric(
    detail ? 80 : 32,
    detail ? 36 : 18,
    (u, v) => shell(2 * PI * u, 132 * v - 66),
    (u, v) => {
      const wave = cos(16 * PI * u)
      return new T.Color(0xff710e).multiplyScalar(0.76 + 0.2 * wave + 0.1 * v)
    },
  )
  for (let j = 0; j < 8; j++) {
    const a = ((j + 0.5) * PI) / 4
    seam(
      Array.from({ length: 17 }, (_, i) => shell(a, i * 8 - 64, 1)),
      2.4,
      0x592912,
    )
    if (detail)
      seam(
        Array.from({ length: 12 }, (_, i) => shell(a - 0.04, i * 9 - 50, 1.1)),
        0.85,
        0xffc13e,
      )
  }
  for (const [y, w, c, m] of [
    [0, 4, gun, 0],
    [0, 1, 0xfeab36, 2],
    [56, 3, carbon, 0],
    [-56, 3, carbon, 0],
    [62, 3, leaf, 0],
    [64, 2, 0xbaef42, 2],
  ]) {
    seam(
      Array.from({ length: detail ? 49 : 25 }, (_, i) =>
        shell((i * PI) / (detail ? 24 : 12), y, 2),
      ),
      w,
      c,
      m,
    )
  }
  fabric(
    24,
    4,
    (u, v) => [
      24 * v * cos(2 * PI * u),
      66 + 4 * (1 - v),
      24 * v * sin(2 * PI * u),
    ],
    0x9afe2f,
    2,
    true,
  )
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2
    fabric(
      16,
      6,
      (u, v) => shell(a + (u - 0.5) * 0.77, 20 * (v - 0.5), 6),
      carbon,
    )
    fabric(
      16,
      4,
      (u, v) => shell(a + (u - 0.5) * 0.63, 8 * (v - 0.5), 7),
      0x84ff3c,
      2,
    )
  }
  return finish()
}
function board(detail) {
  const { fabric, seam, finish } = section(detail)
  // Tapered turbine rails aligned with the flight vector, along +Z.
  function nacelle(x, y, profile, c, m = 0) {
    fabric(
      detail ? 32 : 14,
      profile.length - 1,
      (u, v) => {
        const [z, w, h] = profile[Math.round(v * (profile.length - 1))]
        return [x + w * sin(2 * PI * u), y + h * cos(2 * PI * u), z]
      },
      c,
      m,
      true,
    )
  }
  nacelle(
    0,
    -44,
    [
      [-422, 0, 0],
      [-394, 105, 51],
      [-244, 151, 69],
      [-74, 183, 76],
      [178, 151, 73],
      [387, 68, 52],
      [507, 8, 8],
      [516, 0, 0],
    ],
    gun,
  )
  nacelle(
    0,
    -25,
    [
      [184, 152, 62],
      [236, 139, 61],
      [449, 45, 42],
      [518, 0, 0],
    ],
    amethyst,
  )
  for (const s of [-1, 1]) {
    const strip = (points, r, c, m = 0) =>
      seam(
        points.map(([x, y, z]) => [s * x, y, z]),
        r,
        c,
        m,
      )
    const outlines = [
      [86, 12, 379, -425, 96],
      [292, -18, 310, -358, 112],
      [434, -15, 220, -251, 95],
      [547, -12, 167, -194, 73],
      [598, 4, 147, -264, 61],
      [737, 14, 95, -160, 56],
      [857, 27, 34, -87, 41],
      [909, 43, 2, -169, 31],
      [1074, 96, -75, -132, 17],
      [1223, 202, -218, -228, 8],
      [1267, 278, -324, -326, 1],
    ]
    // The top and underside have separate cambers and a serrated trailing edge.
    function surface(u, v) {
      const idx = min(
        outlines.length - 2,
        Math.floor(u * (outlines.length - 1)),
      )
      const row = outlines[idx],
        next = outlines[idx + 1]
      const [x, y, front, rear, w] = row.map(
        (x, i) => x + (next[i] - x) * (u * (outlines.length - 1) - idx),
      )
      return [
        s * x,
        y + w * (0.36 * sin(PI * v) - 0.05),
        front * (1 - v) + rear * v,
      ]
    }
    fabric(30, detail ? 10 : 6, surface, (u, v) =>
      new T.Color(v < 0.4 ? 0xa5a5cb : 0x645192).multiplyScalar(
        0.63 + 0.27 * sin(14 * u),
      ),
    )
    fabric(
      30,
      4,
      (u, v) => {
        const p = surface(u, v)
        p[1] -= 83 * (1 - u) * sin(PI * v)
        return p
      },
      gun,
    )
    for (const [a, b, c] of [
      [0, 0.085, blade],
      [0.12, 0.31, amethyst],
      [0.65, 0.7, 0x4c4471],
      [0.91, 1, alloy],
    ]) {
      fabric(
        30,
        2,
        (u, v) => {
          const p = surface(u, a + (b - a) * v)
          p[1] += 2
          return p
        },
        c,
      )
    }
    seam(
      outlines.map(([x, y, z]) => [x * s, y, z]),
      4.1,
      blade,
    )
    seam(
      outlines.map(([x, y, z, r]) => [x * s, y, r]),
      4.5,
      0x312352,
    )
    if (detail)
      for (const a of [0.32, 0.45, 0.62, 0.8]) {
        seam(
          Array.from({ length: 10 }, (_, j) => surface(a + j * 0.004, j / 9)),
          2.3,
          carbon,
        )
      }
    // Foot bindings and engraved anti-skid treads.
    nacelle(
      s * 418,
      20,
      [
        [-234, 0, 0],
        [-204, 85, 39],
        [134, 100, 38],
        [203, 7, 3],
      ],
      0x222339,
    )
    for (let j = 0; j < (detail ? 9 : 4); j++)
      strip(
        [
          [348, 47, 141 - j * 38],
          [418, 59, 139 - j * 38],
          [491, 45, 121 - j * 38],
        ],
        4.5,
        alloy,
      )
    nacelle(
      s * 422,
      -39,
      [
        [-367, 92, 71],
        [-283, 105, 83],
        [-96, 104, 75],
        [111, 91, 72],
        [183, 63, 55],
        [245, 0, 0],
      ],
      0x504875,
    )
    nacelle(
      s * 422,
      -39,
      [
        [-393, 87, 69],
        [-353, 99, 79],
        [-319, 103, 82],
      ],
      alloy,
    )
    nacelle(
      s * 422,
      -39,
      [
        [-402, 72, 58],
        [-397, 90, 71],
        [-373, 92, 73],
      ],
      0x18172e,
    )
    nacelle(
      s * 422,
      -39,
      [
        [-415, 0, 0],
        [-412, 30, 24],
        [-405, 72, 60],
      ],
      0xbffaff,
      2,
    )
    for (let i = 0; i < 4; i++) {
      const z = -304 + i * 49
      nacelle(
        s * 422,
        -39,
        [
          [z, 107, 85],
          [z + 7, 107, 85],
        ],
        gun,
      )
      strip(
        [
          [370, 34, z],
          [420, 46, z],
          [484, 34, z],
        ],
        2.8,
        0x92dfff,
        2,
      )
    }
    // Canards, red position beacons and brushed metal power lines.
    strip(
      [
        [116, 3, 375],
        [280, 45, 229],
        [431, 54, 139],
        [667, 50, 77],
        [934, 72, -31],
      ],
      3.5,
      0x9cfaff,
      2,
    )
    strip(
      [
        [421, 46, -137],
        [427, 73, -221],
        [427, 157, -398],
        [421, 26, -282],
      ],
      8.5,
      alloy,
    )
    fabric(
      8,
      3,
      (u, v) => [s * (419 + u * 7), 37 + v * 111 * u, -141 - 161 * u - 101 * v],
      amethyst,
    )
    strip(
      [
        [922, 73, -45],
        [1062, 106, -87],
      ],
      4.5,
      0xff4e31,
      2,
    )
    strip(
      [
        [0, 14, 467],
        [46, 26, 391],
        [112, 41, 270],
        [122, 45, 213],
      ],
      6.2,
      blade,
    )
    strip(
      [
        [21, 24, 435],
        [61, 40, 360],
        [84, 45, 312],
      ],
      5.5,
      0xffbf37,
      2,
    )
  }
  return finish()
}
function plumes(detail) {
  const { fabric, finish } = section(detail)
  for (const s of [-1, 1]) {
    fabric(
      18,
      9,
      (u, v) => [
        s * 422 + sin(u * PI * 2) * 66 * (1 - v),
        -39 + cos(u * PI * 2) * 51 * (1 - v),
        -v * 342,
      ],
      (u, v) => new T.Color(0xe4fcff).lerp(new T.Color(0x24165a), pow(v, 0.48)),
      2,
      true,
    )
  }
  const mesh = finish()
  const m = (mesh.children[0].material = metals[2].clone())
  m.opacity = 0.8
  m.transparent = true
  m.blending = T.AdditiveBlending
  m.depthWrite = false
  mesh.position.z = -0.407
  return mesh
}
function assets(detail) {
  if (!shared.has(!!detail))
    shared.set(!!detail, [
      helmet(detail),
      bomb(detail),
      board(detail),
      plumes(detail),
    ])
  return shared.get(!!detail).map((item) => item.clone())
}
export function equipGoblin(bones, root, detail) {
  equipArmor(bones, detail)
  const [mask, pumpkin, deck, exhaust] = assets(detail)
  bones.head.add(mask)
  pumpkin.name = 'BoostCanister'
  pumpkin.position.set(0.003, -0.131, 0.118)
  bones.hand_l.add(pumpkin)
  const mount = new T.Group()
  mount.add(deck, exhaust)
  root.add(mount)
  return (p, t, menu, cast) => {
    pumpkin.visible =
      menu || (!p.bombTicks && ((!!p.gliding && !p.action) || p.action === 6))
    const open = menu || p.gliding || cast?.zip ? 1 : cast?.fraction || 0
    mount.visible =
      open > 0 && !p.swimming && !p.climbing && !p.ledge && !p.stun
    if (mount.visible) {
      // During play the animated body and both feet bank in deck space.
      // The mount must stay fixed in that space while the rider crouches.
      const folded = 1 - open
      mount.scale.set(1 - 0.84 * folded, 1, 1)
      if (menu) {
        mount.position.set(-0.071, bones.pelvis.position.y - 0.951, 0.211)
        mount.rotation.set(0.092, -0.34, 0.012 * sin(t * 3.2))
      } else {
        mount.position.set(
          0,
          0.012 - (p.ground ? 0 : 0.26 * folded),
          0.04 - 0.95 * folded,
        )
        mount.rotation.set(p.ground ? 0 : -0.32 * folded, 0, 0)
      }
      exhaust.scale.z =
        0.001 *
        (0.85 +
          0.17 * sin(41 * t) +
          0.08 * sin(83 * t) +
          (p.bombTicks
            ? 2.25
            : p.braking
              ? -0.31
              : p.gliding
                ? 0.86
                : 2.8 * (cast?.zip || 0)))
    }
    pumpkin.rotation.set(0.55, t * 1.1, -0.27)
  }
}
