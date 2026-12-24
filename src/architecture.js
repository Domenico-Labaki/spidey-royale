// The source roofs already include the tops of the usable floors. Setbacks
// and spandrels are expressed as fractions of those surveyed envelopes.
const profiles = {
  empire: [
    [0, 1, 1],
    [0.084, 1, 1],
    [0.084, 0.92, 0.94],
    [0.209, 0.92, 0.94],
    [0.209, 0.83, 0.94],
    [0.291, 0.83, 0.94],
    [0.291, 0.746, 0.92],
    [0.389, 0.746, 0.92],
    [0.389, 0.64, 0.92],
    [0.797, 0.64, 0.92],
    [0.797, 0.55, 0.87],
    [0.846, 0.55, 0.87],
    [0.846, 0.46, 0.82],
    [0.879, 0.46, 0.82],
    [0.879, 0.32, 0.68],
    [0.914, 0.32, 0.68],
    [0.914, 0.19, 0.48],
    [1, 0.19, 0.48],
  ],
  chrysler: [
    [0, 1, 1],
    [0.172, 1, 1],
    [0.172, 0.89, 0.94],
    [0.286, 0.89, 0.94],
    [0.286, 0.79, 0.84],
    [0.719, 0.79, 0.84],
    [0.719, 0.7, 0.72],
    [0.82, 0.7, 0.72],
    [0.82, 0.43, 0.43],
    [0.909, 0.43, 0.43],
    [0.909, 0.17, 0.17],
    [1, 0.17, 0.17],
  ],
  vanderbilt: [
    [0, 1, 1],
    [0.826, 0.83, 0.85],
    [0.826, 0.72, 0.79],
    [0.884, 0.72, 0.79],
    [0.884, 0.58, 0.64],
    [0.936, 0.58, 0.64],
    [0.936, 0.4, 0.47],
    [0.972, 0.4, 0.47],
    [0.972, 0.175, 0.19],
    [1, 0.175, 0.19],
  ],
  park: [
    [0, 1, 1],
    [0.141, 1, 1],
    [0.141, 0.58, 0.8],
    [0.256, 0.58, 0.8],
    [0.256, 0.47, 0.71],
    [1, 0.47, 0.71],
  ],
  steinway: [
    [0, 1, 1],
    [0.23, 1, 1],
    [0.23, 0.93, 0.71],
    [0.8, 0.93, 0.71],
    [0.933, 0.87, 0.46],
    [1, 0.76, 0.19],
  ],
  central: [
    [0, 1, 1],
    [0.19, 1, 1],
    [0.19, 0.81, 0.92],
    [0.33, 0.81, 0.92],
    [0.33, 0.94, 0.9],
    [0.95, 0.94, 0.9],
    [0.95, 0.77, 0.86],
    [1, 0.77, 0.86],
  ],
  rockefeller: [
    [0, 1, 1],
    [0.166, 1, 1],
    [0.166, 0.918, 0.86],
    [0.494, 0.918, 0.86],
    [0.494, 0.85, 0.76],
    [0.932, 0.85, 0.76],
    [0.932, 0.71, 0.67],
    [1, 0.71, 0.67],
  ],
  hudson: [
    [0, 1, 1],
    [0.26, 1, 1],
    [0.77, 0.82, 0.77],
    [0.82, 0.82, 0.77],
    [0.82, 0.81, 0.76],
    [1, 0.45, 0.59],
  ],
  slab: [
    [0, 1, 1],
    [1, 1, 1],
  ],
}
export function tower(b) {
  if (b.landmark === 'Empire State') return 'empire'
  if (b.landmark === 'Chrysler') return 'chrysler'
  if (b.landmark === 'One World Trade') return 'trade'
  if (b.landmark === 'Flatiron') return 'flatiron'
  if (b.landmark === 'Grand Central') return 'terminal'
  if (b.h === 226 && b.x === 38.3) return 'vanderbilt'
  if (b.h === 226 && b.x === 46.9) return 'park'
  if (b.h === 231 && b.x === -81.8) return 'steinway'
  if (b.h === 250 && b.x === -152.1) return 'central'
  if (b.h === 135 && b.x === -49.1) return 'rockefeller'
  if (b.h === 204 && b.x === -315.3) return 'hudson'
  return null
}
export function tiersFor(kind) {
  return profiles[kind] || profiles.slab
}
export function cladding(kind, style) {
  switch (kind) {
    case 'park':
    case 'chrysler':
    case 'empire':
    case 'rockefeller':
      return 6
    case 'trade':
    case 'vanderbilt':
    case 'central':
    case 'steinway':
    case 'hudson':
      return 7
    case 'terminal':
    case 'flatiron':
      return 0
    default:
      return style
  }
}

// A square podium connects to a roof rotated by 45 degrees. Pair each
// north/south/east/west facet with its neighbouring inverted triangle.
export function tradeTower(b, pt, indices, start) {
  const { x, z, h, w, d } = b,
    a = w / 2,
    c = d / 2
  const base = [
    [-a, -c],
    [a, -c],
    [a, c],
    [-a, c],
  ]
  const roof = [
    [0, -c],
    [a, 0],
    [0, c],
    [-a, 0],
  ]
  const plinth = 27
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4,
      m = start + 7 * k
    const paint = (p, y, u, i, col) =>
      pt(x + p[0], y, z + p[1], u, (y - plinth) / 32, i, col)
    const tint = [0.68, 0.89, 1.15, 0.77][k]
    const wall = [tint * 0.82, tint, tint * 1.1]
    const cut = [tint * 0.49, tint * 0.63, tint * 0.79]
    paint(base[k], 0, 0, 4, wall)
    paint(base[j], 0, 1, 4, wall)
    paint(base[k], plinth, 0, 7, wall)
    paint(base[j], plinth, 1.5, 7, wall)
    paint(roof[k], h, 0.75, 7, wall)
    paint(roof[k], h, 0, 7, cut)
    paint(roof[j], h, 1, 7, cut)
    indices.push(
      m,
      m + 1,
      m + 2,
      m + 1,
      m + 3,
      m + 2,
      m + 2,
      m + 3,
      m + 4,
      m + 5,
      m + 6,
      m + 3,
    )
  }
  indices.push(
    start + 4,
    start + 11,
    start + 18,
    start + 4,
    start + 18,
    start + 25,
  )
}

export function details(
  b,
  kind,
  { add, box, tube, solid, trim, arc, triangle },
) {
  const { x, z, h, w, d, p } = b
  const stone = 0xd0c7b4,
    steel = 0xa9bfca,
    bright = 0xe1e9ec,
    shade = 0x405466,
    black = 0x172b3d
  const block = (y, sx, sy, sz, c, dx = 0, dz = 0, angle = 0) =>
    add(x + dx, y, z + dz, sx, sy, sz, c, solid, box, angle)
  const drum = (y, r, l, c) => add(x, y, z, r, l, r, c, solid, tube)
  const light = (y) => add(x, y, z, 0.35, 0.42, 0.35, 0xff5945, trim)
  function ribs(y0, y1, rx, rz, count, color) {
    for (const s of [-1, 1]) {
      for (let i = 0; i <= count; i++) {
        block(
          (y0 + y1) * 0.5,
          i % 3 ? 0.136 : 0.26,
          y1 - y0,
          0.25,
          color,
          rx * (i / count - 0.5),
          (s * rz) / 2,
        )
      }
      for (let i = 1; i < 6; i++)
        block(
          (y0 + y1) * 0.5,
          0.25,
          y1 - y0,
          0.156,
          color,
          (s * rx) / 2,
          rz * (i / 6 - 0.5),
        )
    }
  }
  if (kind === 'empire') {
    for (const [y, sx, sz] of profiles.empire) {
      if (!y || y === 1) continue
      block(y * h - 0.12, w * sx + 0.21, 0.3, d * sz + 0.24, stone)
    }
    ribs(78, 159, w * 0.64, d * 0.92, 14, stone)
    ribs(160, 169, w * 0.55, d * 0.87, 12, stone)
    ribs(170, 176, w * 0.46, d * 0.82, 10, stone)
    block(176.1, 13.3, 0.48, 9.53, shade)
    block(176.57, 12.5, 0.46, 9.06, bright)
    ribs(176.7, 183, w * 0.32, d * 0.68, 8, bright)
    drum(183, 8.4, 0.68, steel)
    drum(184.5, 6.3, 2.7, shade)
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6
      block(
        192,
        0.34,
        17,
        0.32,
        bright,
        3.03 * Math.sin(a),
        3.03 * Math.cos(a),
        a,
      )
    }
    for (const y of [186, 188, 198, 200, 201]) drum(y, 6.69, 0.49, steel)
    drum(202, 4.87, 2.48, black)
    drum(203.43, 5.46, 0.46, bright)
    drum(205.17, 3.1, 3.26, steel)
    for (let i = 0; i < 7; i++) {
      drum(208 + 3.3 * i, 2.48 - 0.31 * i, 3.46, i % 2 ? steel : bright)
      drum(209.59 + 3.3 * i, 2.72 - 0.3 * i, 0.22, shade)
    }
    drum(231, 0.28, 4.9, bright)
    light(233.58)
  } else if (kind === 'chrysler') {
    ribs(48, 110, w * 0.79, d * 0.84, 6, stone)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2,
        dx = Math.sin(a),
        dz = Math.cos(a)
      // The stepped fan faces carry alternating radial triangular lights.
      for (let j = 0; j < 7; j++) {
        const r = 4.44 - 0.489 * j,
          base = 124.41 + 4.13 * j,
          rise = 6.15 - 0.326 * j
        const skin = (geo, y, depth, width, height, c, offset = 0) => {
          add(
            x + dx * depth + dz * offset,
            y,
            z + dz * depth - dx * offset,
            width,
            height,
            1,
            c,
            solid,
            geo,
            a,
          )
        }
        skin(arc, base, r, r * 2, rise, j % 2 ? steel : bright)
        skin(
          arc,
          base,
          r + 0.022,
          r * 1.91,
          rise - 0.31,
          j % 2 ? bright : steel,
        )
        skin(arc, base, r + 0.04, r * 1.83, rise - 0.51, j % 2 ? steel : bright)
        for (let m = -3; m <= 3; m++) {
          const height = (rise - 0.97) * Math.sqrt(1 - (m * 0.235) ** 2)
          skin(
            triangle,
            base + 0.37,
            r + 0.075,
            r * 0.177,
            height,
            black,
            m * r * 0.227,
          )
        }
      }
      block(113.19, 0.91, 0.55, 2.21, bright, dx * 4.59, dz * 4.59, a)
      block(113.08, 1.36, 1.32, 1.52, steel, dx * 4, dz * 4, a)
    }
    for (const y of [110.12, 111.12, 124.43]) block(y, 9.62, 0.48, 9.97, bright)
    drum(154.76, 1.44, 4.88, steel)
    drum(162.7, 0.51, 11.89, bright)
    light(168.7)
  } else if (kind === 'trade') {
    block(26.89, w + 0.14, 0.55, d + 0.14, steel)
    block(h + 0.038, w * 0.712, 0.42, d * 0.712, steel, 0, 0, Math.PI / 4)
    drum(h + 2.24, 6.92, 3.96, shade)
    for (const y of [1, 2.44, 3.8]) drum(h + y, 7.67, 0.32, bright)
    drum(h + 13.1, 1.36, 25.9, steel)
    drum(h + 35, 0.77, 21, steel)
    drum(h + 49, 0.33, 10, bright)
    for (let i = 0; i < 9; i++)
      drum(h + 6 + i * 4.3, 1.78 - 0.11 * i, 0.31, shade)
    light(h + 54.15)
  } else if (kind === 'vanderbilt') {
    for (const [f, sx, sz] of profiles.vanderbilt.slice(2)) {
      block(f * h, w * sx + 0.14, 0.72, d * sz + 0.17, steel)
    }
    block(204, 0.77, 29, 1, steel, 1.44, 1.79)
    drum(h + 5, 0.3, 11, bright)
    light(h + 10.5)
  } else if (kind === 'park') {
    for (let i = 0; i < 6; i++) {
      const f = 72 + 26 * i
      block(f, w * 0.47 + 0.09, 2.39, d * 0.71 + 0.09, black)
      for (const y of [-1.17, 0, 1.17])
        block(f + y, w * 0.47 + 0.17, 0.19, d * 0.71 + 0.17, stone)
    }
  } else if (kind === 'rockefeller') {
    ribs(68, 125, w * 0.85, d * 0.76, 18, stone)
    block(135.62, 19.21, 1.42, 6, stone)
    block(137.54, 14.43, 2.42, 5.2, steel)
  } else if (kind === 'hudson') {
    block(166, 9.85, 0.49, 8.82, steel, 10.82, 10.96, Math.PI / 4)
    block(166.53, 9.73, 0.65, 8.64, shade, 10.82, 10.96, Math.PI / 4)
  } else if (kind === 'flatiron') {
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length,
        dx = p[j] - p[i],
        dz = p[j + 1] - p[i + 1]
      for (const y of [6, 9, 32, 41, 46, 48.8, 49.28]) {
        add(
          p[i] + dx / 2,
          y,
          p[i + 1] + dz / 2,
          Math.hypot(dx, dz) + 0.31,
          y > 48 ? 0.56 : 0.22,
          0.41,
          stone,
          solid,
          box,
          -Math.atan2(dz, dx),
        )
      }
    }
  } else if (kind === 'terminal') {
    block(h + 0.41, w + 0.36, 0.96, d + 0.37, stone)
    for (let i = -1; i <= 1; i++) {
      add(x + i * 4.83, 8, z + d / 2 + 0.21, 3.44, 11, 1, shade, solid, arc)
      for (let j = -2; j <= 2; j++)
        block(12, 0.095, 8, 0.13, stone, i * 4.83 + j * 0.6, d / 2 + 0.29)
    }
  }
}
