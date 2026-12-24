import * as T from 'three'

// Model coordinates are millimetres relative to the head joint. Both rows of
// teeth, the gum tissue and the mouth lining follow the same dental arches.
const { abs, sin, cos, PI, sqrt, exp, max, min, pow } = Math
const V = (x, y, z) => new T.Vector3(x, y, z)
const clamp = (x) => Math.min(1, Math.max(0, x))
const bell = (x, m, w) => exp(-(((x - m) / w) ** 2))
const cache = new Map()

function material(body, roughness, metalness = 0, extra = {}) {
  return new T.MeshStandardMaterial({
    color: body,
    roughness,
    metalness,
    side: T.DoubleSide,
    vertexColors: true,
    ...extra,
  })
}
function build(detail) {
  const black = material(0x161722, 0.33, 0.27)
  // Local veins and raised capillaries stay attached as the jaw flexes.
  black.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 skinP;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n skinP=position;',
      )
    shader.fragmentShader =
      'varying vec3 skinP;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
    #include <normal_fragment_maps>
    vec3 tar=skinP*0.61;
    vec3 grain=sin(tar.zyx + 2.9*sin(tar.xzy*.72) + 1.3*cos(tar.yzx*1.317));
    float web=pow(0.5+0.5*sin(0.62*tar.y+0.27*tar.x+1.2*sin(tar.z*.37+grain.x*.6)),12.);
    float fade=1.-smoothstep(1.5,7.0,length(dFdx(skinP))+length(dFdy(skinP)));
    diffuseColor.rgb*=0.89+fade*(0.2*grain.z+web*.51);
    normal=normalize(normal+fade*(grain*.033+vec3(.06*web)));
  `,
      )
  }
  const lens = material(0xe8effa, 0.31, 0.09, {
    emissive: 0xa4bcd3,
    emissiveIntensity: 0.53,
  })
  const gum = material(0x6b101c, 0.35),
    pit = material(0x210817, 0.48),
    ivory = material(0xffebce, 0.29, 0.04)
  const red = material(0xbd243f, 0.235, 0.02),
    wet = material(0xc2efff, 0.07, 0.17, {
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    })
  const root = new T.Group(),
    mandible = new T.Group(),
    lash = new T.Group()
  mandible.name = 'jaw'
  mandible.position.set(0, -4, 25)
  root.add(mandible)
  lash.name = 'tongue'
  lash.position.set(0, -62, 120)
  root.add(lash)
  const batches = []
  function sculpt(mat, parent = root) {
    const vertices = [],
      index = [],
      rgb = []
    function surface(nx, ny, point, col = () => 1) {
      const start = vertices.length / 3
      for (let j = 0; j <= ny; j++)
        for (let i = 0; i <= nx; i++) {
          const a = i / nx,
            b = j / ny
          const p = point(a, b).sub(parent.position),
            c = col(a, b)
          vertices.push(p.x, p.y, p.z)
          if (typeof c === 'number') rgb.push(c, c, c)
          else rgb.push(...c)
          if (i && j) {
            const n = start + i + j * (nx + 1),
              prev = n - nx - 1
            index.push(prev - 1, prev, n, prev - 1, n, n - 1)
          }
        }
    }
    // A swept elliptical cross-section. The longitudinal frame follows the
    // centreline, including the recurved tooth tips and tongue.
    function sweep(
      path,
      rad,
      steps,
      sides,
      col,
      axis = V(0, 0, 1),
      depth = 1,
      groove = false,
    ) {
      const curve = new T.CatmullRomCurve3(path),
        frames = []
      for (let i = 0; i <= steps; i++) {
        const t = i / steps,
          P = curve.getPoint(t),
          N = curve.getTangent(t)
        const X = V(0, 0, 0).crossVectors(N, axis).normalize()
        const Y = V(0, 0, 0).crossVectors(X, N).normalize()
        frames.push({ P, X, Y, R: rad(t) })
      }
      surface(
        sides,
        steps,
        (q, t) => {
          const { P, X, Y, R } = frames[Math.round(t * steps)],
            a = q * PI * 2
          const ridge = groove ? 0.22 * bell(cos(a), 0, 0.16) : 0
          return P.clone()
            .addScaledVector(X, R * cos(a))
            .addScaledVector(Y, R * depth * sin(a) * (1 - ridge))
        },
        col,
      )
    }
    batches.push(() => {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
      g.setIndex(index)
      g.computeVertexNormals()
      parent.add(new T.Mesh(g, mat))
    })
    return { surface, sweep }
  }
  const scalp = sculpt(black),
    jaw = sculpt(black, mandible),
    eye = sculpt(lens),
    mouth = sculpt(pit)
  const top = sculpt(gum),
    bottom = sculpt(gum, mandible),
    upper = sculpt(ivory),
    lower = sculpt(ivory, mandible)
  const tongue = sculpt(red, lash)
  const quality = detail ? 1 : 0.5
  function skull(a, y) {
    const s = sin(a),
      c = cos(a),
      f = max(0, c),
      l = abs(a)
    const radius = sqrt(max(0.00001, 1 - ((y - 54) / 139) ** 2))
    const width = 119 * radius + 4 * bell(y, 24, 16) * f
    const cheek = bell(l, 0.81, 0.32) * bell(y, 21, 13)
    const brow = bell(y, 55 + l * 38, 13) * bell(l, 0.65, 0.52)
    const bridge = bell(l, 0, 0.16) * bell(y, 30, 22)
    const socket = bell(y, 34 + l * 32, 22) * bell(l, 0.55, 0.5)
    const creases = 1.15 * cos(a * 48 + sin(y * 0.103) * 2.1) * sin(y * 0.077)
    const lift =
      (8 * cheek + 6 * brow + 4 * bridge - 4 * socket + creases) * radius
    return V(
      (width + lift) * s,
      y,
      8 + (146 * radius + lift) * c + 5 * f * bell(y, 10, 12),
    )
  }
  const spread = 1.32
  const upperY = (u) => -2 + 18 * pow(abs(u), 2.3) + 3 * cos(u * PI * 2)
  const lip = (u) => skull(u * spread, upperY(u))
  const chin = (u) => {
    const a = u * spread,
      k = pow(abs(u), 2.6)
    return V(
      sin(a) * (85 + 29 * k),
      -95 + 114 * k,
      31 + (120 - 42 * k) * cos(a),
    )
  }
  const mapU = (q) => q * 2 - 1
  scalp.surface(
    104 * quality,
    52 * quality,
    (q, t) => {
      const a = PI * mapU(q),
        b = clamp((abs(a) - spread) / 1.2)
      const y = upperY(clamp(abs(a) / spread)) - b * b * (3 - 2 * b) * 97
      return skull(a, y + (193 - y) * sin(t * PI * 0.5))
    },
    (q, t) => {
      const a = mapU(q) * PI
      const v =
        0.85 +
        0.15 * cos(84 * a + 8 * sin(t * 12)) +
        0.26 * bell(abs(a), 1.19, 0.17) * bell(t, 0.08, 0.03)
      return [v * 0.83, v * 0.94, v * 1.12]
    },
  )
  // Scalloped eye patches sweep from the brow toward the temples.
  for (const side of [-1, 1]) {
    const edge = (q, t) => {
      const a = 0.068 + q * 1.438
      const shape = pow(sin(q * PI), 0.59)
      const bottom = 40 - 23 * bell(q, 0.25, 0.21) + 80 * pow(q, 3.3)
      const hooks =
        23 * bell(q, 0.061, 0.045) +
        16 * bell(q, 0.89, 0.04) -
        6 * bell(q, 0.74, 0.043)
      const upper =
        bottom +
        (68 + hooks * 2.7) * shape * (1.07 - 0.55 * q) +
        6 * sin(19 * q) * shape
      const y = bottom + (upper - bottom) * t
      const p = skull(a * side, y)
      const r = 2 + 3.4 * sin(PI * t) * shape
      p.x += r * side * sin(a)
      p.z += r * cos(a)
      return p
    }
    eye.surface(52 * quality, 12 * quality, edge, (q, t) => {
      const r = (0.88 + 0.22 * t) * (0.81 + 0.19 * pow(sin(PI * t), 0.23))
      return [r, r * 1.03, r * 1.09]
    })
    for (let s = 0; s < 2; s++) {
      const points = Array.from({ length: 23 }, (_, i) => edge(i / 22, s))
      scalp.sweep(
        points,
        (t) => 0.28 + 1.6 * sin(t * PI),
        30,
        5,
        () => 0.57,
        V(0, 1, 0),
      )
    }
    if (detail)
      for (let i = 0; i < 5; i++) {
        const path = Array.from({ length: 16 }, (_, j) => {
          const t = j / 15,
            a = side * (0.81 + 0.105 * i + 0.38 * t - 0.21 * sin(t * PI))
          const p = skull(a, 32 + 155 * t - i * 1.9)
          return p.multiply(V(1.004, 1, 1.004))
        })
        scalp.sweep(
          path,
          (t) => 1.3 * sin(PI * t),
          22,
          5,
          () => 1.15,
        )
      }
  }
  // Mouth cavity flares towards the lip and contracts deeply at its centre.
  mouth.surface(
    60 * quality,
    20 * quality,
    (q, t) => {
      const u = mapU(q),
        p = lip(u).lerp(chin(u), t)
      p.z -= 6 + (69 - 58 * u * u) * sin(PI * t)
      p.x *= 0.955 - 0.18 * sin(PI * t) * (1 - u * u)
      return p
    },
    (q, t) => {
      const f = 0.15 + 0.78 * mapU(q) ** 2 + 0.53 * cos(PI * 2 * t) ** 2
      return [f, f * 0.6, f * 0.5]
    },
  )
  // A glistening fold along the rictus binds the upper and lower gumlines.
  for (const side of [-1, 1]) {
    top.surface(
      24 * quality,
      24 * quality,
      (q, t) => {
        const u = side * (0.59 + 0.37 * q)
        const p = lip(u).lerp(chin(u), t)
        const stretch = sin(PI * t),
          f = 1 - q
        p.x += side * (2 - 10 * stretch * f)
        p.z -= 3 + 15 * stretch * f
        return p
      },
      (q, t) => {
        const c =
          0.17 +
          0.43 * pow(q, 1.2) +
          0.32 * cos(PI * t) ** 2 +
          0.06 * sin(q * 42)
        return [c, c * 0.67, c * 0.74]
      },
    )
    if (detail)
      for (let i = 0; i < 4; i++) {
        const u = side * (0.656 + i * 0.067)
        const a = lip(u),
          b = chin(u)
        const mid = a
          .clone()
          .lerp(b, 0.56)
          .add(V(-2 * side, -1, -3))
        top.sweep(
          [a, mid, b],
          (t) => 0.62 + 1.7 * cos(PI * t) ** 2,
          10,
          6,
          () => 0.79,
        )
      }
  }
  // A continuous curved lower jaw extends around the neck to the ear hinge.
  jaw.surface(
    72 * quality,
    20 * quality,
    (q, t) => {
      const u = mapU(q),
        a = u * spread,
        lip = chin(u),
        bend = sin(t * PI)
      const back = V(
        95 * sin(a),
        -112 + 95 * pow(abs(u), 1.7),
        -47 + 54 * cos(a),
      )
      const p = lip.lerp(back, t)
      p.x += 12 * sin(a) * bend
      p.y -= bend * (34 - 19 * abs(u))
      p.z += 12 * bend
      return p
    },
    (q, t) => 0.65 + 0.39 * sin(t * PI),
  )
  jaw.surface(44 * quality, 14 * quality, (q, t) => {
    const side = mapU(q),
      a = side * spread,
      lower = -112 + 95 * pow(abs(side), 1.7)
    return V(95 * sin(a), lower + (22 - lower) * t, -47 + 54 * cos(a) - t * 23)
  })
  for (const side of [-1, 1]) {
    // Adductor bands blend the lateral edges of the open mouth into the cheek.
    scalp.surface(
      18 * quality,
      22 * quality,
      (q, t) => {
        const u = side * (1 - 0.3 * q),
          a = side * (1.57 + q * 0.59)
        const p = lip(u).lerp(chin(u), t)
        p.x += side * (-1 + 5 * sin(PI * t))
        const point = skull(a, 22 - 89 * t)
        return p.lerp(point, pow(q, 0.7))
      },
      (q, t) => 0.83 + 0.22 * sin(q * 19 + t),
    )
  }
  function arc(topArch, u, offset) {
    const p = topArch ? lip(u) : chin(u)
    return p.addScaledVector(V(sin(u * spread), 0, cos(u * spread)), offset)
  }
  for (const isTop of [true, false]) {
    const s = isTop ? -1 : 1
    const row = isTop ? upper : lower,
      gums = isTop ? top : bottom
    const points = Array.from({ length: 43 }, (_, i) =>
      arc(isTop, (i / 21 - 1) * 0.977, -3.6),
    )
    gums.sweep(
      points,
      (t) => 1.7 + 7.5 * pow(sin(PI * t), 0.41),
      72 * quality,
      10 * quality,
      (q, t) => 0.75 + 0.27 * cos(t * PI * 44),
      V(0, 1, 0),
    )
    const count = isTop ? 25 : 23
    for (let i = 0; i < count; i++) {
      const u = ((i - (count - 1) * 0.5) * 1.81) / count
      const tooth = arc(isTop, u, -1.8)
      const side = sin(u * spread),
        z = cos(u * spread)
      const depth = chin(u).distanceTo(lip(u))
      const fang = bell(abs(u), 0.372, 0.071)
      const length = min(
        depth * 0.53,
        (isTop ? 37 : 25) + fang * 17 + sin(43 * i) * 4.5 + cos(i * 7) * 3.1,
      )
      const rad = 6.75 + sin(i * 62) * 0.63 + fang * 0.89
      const axis = V(side, 0, z)
      const a = tooth.clone().add(V(0, -s * 4, 0))
      const b = tooth
        .clone()
        .addScaledVector(axis, 1.85)
        .add(V(0, s * length * 0.41, 0))
      const c = tooth
        .clone()
        .addScaledVector(axis, -6)
        .add(V(-u * length * 0.14, s * length, 0))
      const light = 0.9 + 0.1 * cos(i * 3)
      row.sweep(
        [a, b, c],
        (t) => rad * pow(1 - t, 0.8) + 0.07,
        detail ? 9 : 5,
        detail ? 10 : 5,
        (q, t) => {
          const f = light * (0.47 + 0.75 * sin(t * 2.3))
          return [f, f * (0.69 + 0.35 * t), f * (0.46 + 0.54 * t)]
        },
      )
    }
  }
  // The occipital sweep blends the skull with the suit's neckline.
  scalp.surface(
    44 * quality,
    16 * quality,
    (q, t) => {
      const a = q * 2 * PI
      const width = 49 + 34 * sin(PI * t) + 4 * cos(a * 8 + 3 * t)
      return V(
        width * sin(a),
        -171 + 151 * t,
        -48 + 20 * t + (41 + 45 * sin(PI * t)) * cos(a),
      )
    },
    (q, t) => 0.62 + 0.11 * sin(24 * PI * q),
  )
  // Inset tongue root and a twisting, grooved tip.
  tongue.sweep(
    [
      V(0, -69, 75),
      V(3, -62, 128),
      V(19, -51, 175),
      V(49, -53, 209),
      V(92, -64, 213),
      V(108, -49, 188),
      V(98, -33, 164),
    ],
    (t) => 24 * (1 - t) ** 0.7 + 0.3,
    detail ? 56 : 23,
    detail ? 24 : 10,
    (q, t) => {
      const c = 1 - 0.43 * bell(cos(2 * PI * q), 0, 0.19)
      return [c * (0.54 + t), c * 0.67, c * 0.78]
    },
    V(0, 1, 0),
    0.51,
    true,
  )
  if (detail) {
    const drool = sculpt(wet)
    for (const u of [-0.68, 0.56, 0.74]) {
      const a = arc(true, u, 1),
        b = arc(false, u, 0)
      const middle = a
        .clone()
        .lerp(b, 0.62)
        .add(V(1, -4, 6))
      drool.sweep(
        [a, middle, b],
        (t) => 0.56 + 1.74 * pow(abs(t * 2 - 1), 4),
        13,
        6,
      )
    }
    for (const u of [-0.51, 0.33]) {
      const a = arc(false, u, 5),
        b = a.clone().add(V(2, -24, 4))
      drool.sweep(
        [
          a,
          a
            .clone()
            .lerp(b, 0.7)
            .add(V(0, 2, 2)),
          b,
        ],
        (t) => 0.5 + 1.6 * bell(t, 0.92, 0.07),
        16,
        6,
      )
    }
  }
  // Tapered back filaments follow the shoulder girdle. The skin ridges and
  // white striations are swept into one mesh per side to keep draw calls low.
  for (const side of [-1, 1]) {
    const arms = new T.Group()
    arms.name = side < 0 ? 'leftFibres' : 'rightFibres'
    root.add(arms)
    const skin = sculpt(black, arms)
    const length = side < 0 ? 1 : 0.82
    const a = [
      V(0, 0, 0),
      V(89 * side, 38, -66),
      V(182 * side, 115, -136),
      V(257 * side, 107, -185),
      V(327 * side, 75, -226),
      V(414 * side, 123, -223),
      V(441 * side, 197, -177),
    ]
    const b = [
      V(0, 0, 0),
      V(58 * side, -32, -45),
      V(129 * side, -162, -82),
      V(242 * side, -201, -93),
      V(295 * side, -161, -153),
      V(312 * side, -82, -221),
    ]
    const c = [
      V(0, 0, 0),
      V(87 * side, 2, -72),
      V(153 * side, 32, -98),
      V(201 * side, 22, -186),
      V(281 * side, -19, -251),
      V(389 * side, -9, -255),
    ]
    for (const [j, path] of [a, b, c].entries()) {
      if (j === 2 && !detail) continue
      for (const p of path) p.multiplyScalar(length)
      skin.sweep(
        path,
        (t) =>
          0.14 +
          (j === 0 ? 35 : 17) * pow(1 - t, 1.24) * (1 - 0.14 * sin(23 * t)),
        36 * quality,
        12 * quality,
        (q, t) => 1.02 + 0.68 * sin(q * PI * 6 + t * 16),
      )
      if (detail) {
        for (let k = 0; k < 2; k++) {
          const edge = path.map((p, i) =>
            p
              .clone()
              .add(
                V(0, cos(i + k * 3) * 13, sin(i + k * 3) * 12).multiplyScalar(
                  1 - i / path.length,
                ),
              ),
          )
          skin.sweep(
            edge,
            (t) => 0.1 + 8 * pow(1 - t, 1.3),
            35,
            6,
            (q, t) => 1.34 + 0.86 * sin(q * 12 + t * 17),
          )
        }
      }
    }
  }
  for (const emit of batches) emit()
  root.scale.set(0.00094, 0.00102, 0.001)
  return root
}

export function equipVenom(bones, root, detail) {
  const key = !!detail
  if (!cache.has(key)) cache.set(key, build(key))
  const model = cache.get(key).clone()
  bones.head.add(model)
  const fibres = ['leftFibres', 'rightFibres'].map((name, i) => {
    const a = model.getObjectByName(name)
    a.removeFromParent()
    a.position.set((i ? 1 : -1) * 0.102, 0.22, -0.076)
    bones.spine_03?.add(a)
    return a
  })
  const jaw = model.getObjectByName('jaw'),
    tongue = model.getObjectByName('tongue')
  return (p, t, menu) => {
    const attack = p?.action ? clamp((p.anim || 0) * 4) : 0
    for (let i = 0; i < 2; i++) {
      const a = fibres[i],
        s = i ? 1 : -1,
        cast = p?.rope || p?.action === 6 || p?.grip >= 0
      const size = 0.001 * (cast ? 1.48 : menu ? 0.89 : attack ? 0.95 : 0.36)
      a.scale.set(size, size, size)
      a.rotation.set(
        0.115 * sin(t * 2 + 0.4 * i),
        s * 0.14 * sin(2 * t + 3 * i),
        s * (0.53 + 0.24 * sin(t * 2.8 + i * 3) - 0.64 * attack),
      )
    }
    jaw.rotation.x = -0.038 + 0.039 * sin(3 * t) + 0.085 * attack
    tongue.rotation.x = 0.069 * cos(4 * t) + attack * 0.12
    tongue.rotation.y = 0.21 * sin(2 * t) + 0.08 * sin(6.1 * t)
    tongue.rotation.z = 0.081 * sin(t * 3.7)
    model.rotation.set(
      (menu ? 0.047 : 0) + 0.01 * sin(2 * t),
      0.032 * sin(t) - (menu ? 0.11 : 0),
      0.037 * cos(1.1 * t),
    )
  }
}
