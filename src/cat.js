import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { sin, cos, PI } = Math
const V = T.Vector3

// Tapered elliptical strands with a moving frame for the swept fringe.
function strand(path, width, depth, steps = 16, ribs = 9, cut = 3) {
  const curve = new T.CatmullRomCurve3(path.map((p) => new V(...p)))
  const v = [],
    ix = [],
    shade = []
  let axis = new V(0, 0, 1)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      o = curve.getPoint(t),
      dir = curve.getTangent(t)
    if (Math.abs(axis.dot(dir)) > 0.985) axis = new V(0, 1, 0)
    const u = new V().crossVectors(dir, axis).normalize()
    axis.crossVectors(u, dir).normalize()
    const size = (0.76 + 0.24 * sin(PI * t)) * (1 - t ** cut)
    for (let j = 0; j < ribs; j++) {
      const a = (j * 2 * PI) / ribs
      const p = o
        .clone()
        .addScaledVector(u, width * size * cos(a))
        .addScaledVector(axis, depth * size * sin(a))
      v.push(...p.toArray())
      const b = (0.86 + 0.14 * cos(7 * a)) * (0.77 + 0.23 * sin(PI * t))
      shade.push(b * 0.95, b * 0.96, b)
      const n = i * ribs + j,
        k = i * ribs + ((j + 1) % ribs)
      if (i) ix.push(n - ribs, n, k, k, k - ribs, n - ribs)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(shade, 3))
  geo.setIndex(ix)
  geo.computeVertexNormals()
  return geo
}

function mount(q, geo, color, roughness = 0.46, metalness = 0.085) {
  const mat = new T.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    vertexColors: !!geo.attributes.color,
    side: T.DoubleSide,
  })
  const m = new T.Mesh(geo, mat)
  q.add(m)
  return m
}

// The skinned CC0 head already includes a connected face and neck. Adjust its
// cheekbones, jaw taper and nose bridge in bind space so the animation stays continuous.
function sculptFace(bones) {
  const skin = bones.Root.parent?.children.find((o) => o.isSkinnedMesh)
  if (!skin || skin.geometry.userData.felicia) return
  const geo = skin.geometry
  geo.userData.felicia = true
  const p = geo.attributes.position
  const gauss = (x) => Math.exp(-x * x)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i) - 1.8282,
      z = p.getZ(i) - 0.051
    if (y < -0.102 || y > 0.143 || z < -0.029) continue
    const focus = T.MathUtils.smoothstep(z, -0.029, 0.062)
    const a = Math.abs(x)
    const cheek = gauss((a - 0.049) / 0.026) * gauss((y - 0.009) / 0.025)
    const nose = gauss(x / 0.022) * gauss(y / 0.027)
    const jaw = gauss((y + 0.058) / 0.029)
    const chin = gauss((y + 0.071) / 0.021) * gauss(x / 0.032)
    const smile = gauss((a - 0.023) / 0.012) * gauss((y + 0.031) / 0.013)
    p.setXYZ(
      i,
      x * (1 + focus * (-0.188 * jaw - 0.19 * nose + 0.021 * cheek)),
      y + 1.8282 + focus * (0.0031 * smile + 0.004 * nose - 0.001 * chin),
      z +
        0.051 +
        focus * (0.004 * cheek - 0.005 * nose + 0.003 * chin + 0.0003 * smile),
    )
  }
  p.needsUpdate = true
  geo.computeVertexNormals()
  // Keep contour and blush anchored to the bind pose as the neck turns.
  const textile = skin.material.onBeforeCompile
  skin.material.onBeforeCompile = (shader, renderer) => {
    textile(shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      if (rest.y > 1.727 && rest.z > .083) {
        vec2 f = vec2(abs(rest.x),rest.y-1.8282)*1000.;
        float blush = length((f-vec2(49.,-6.))/vec2(27.,17.));
        float contour = length((f-vec2(57.,-25.))/vec2(18.,25.));
        float lipShadow = length((f-vec2(0.,-43.))/vec2(19.,6.));
        float alar = length(vec2(f.x-10.,(f.y+5.8-.20*(f.x-10.))*2.25));
        float bridge = length(f/vec2(5.,14.));
        vec3 skinTint = diffuseColor.rgb * vec3(1.05,1.08,1.16);
        skinTint *= 1.-vec3(.045,.215,.155)*exp(-blush*blush);
        skinTint *= 1.-.18*exp(-contour*contour)-.25*exp(-lipShadow*lipShadow);
        skinTint *= 1.-.53*exp(-alar*alar*.018);
        skinTint = mix(skinTint,vec3(.07,.012,.011),1.-smoothstep(2.,5.5,alar));
        skinTint += vec3(.17,.13,.12)*exp(-bridge*bridge);
        diffuseColor.rgb = mix(diffuseColor.rgb,skinTint,smoothstep(.083,.15,rest.z));
      }
      `,
    )
  }
}

function grid(nx, ny, fn) {
  const verts = [],
    indices = [],
    uv = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx,
        v = j / ny
      verts.push(...fn(u, v))
      uv.push(u, v)
      if (i && j) {
        const a = j * (nx + 1) + i
        indices.push(a - nx - 2, a - nx - 1, a, a - nx - 2, a, a - 1)
      }
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function lips(head) {
  const lipstick = mount(
    head,
    grid(58, 20, (u, v) => {
      const f = u * 2 - 1,
        q = Math.abs(f),
        t = v * 2 - 1
      const w = 1 - q ** 1.77,
        height = t > 0 ? 0.007 + 0.0022 * sin(q * PI * 2) : 0.0115
      return [
        0.029 * f,
        -0.0295 +
          0.0023 * q ** 2 +
          0.001 * f +
          0.0006 * cos(5 * f) +
          t * w * height,
        0.1336 -
          0.0204 * q ** 2 +
          w *
            (0.0019 * sin(PI * Math.abs(t)) -
              (t < 0 ? 0.0075 : 0.0051) * t ** 2),
      ]
    }),
    0xc83f4a,
    0.3,
    0.01,
  )
  lipstick.material.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec2 lip;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n lip=uv;',
      )
    s.fragmentShader =
      'varying vec2 lip;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
      vec2 l=lip-.5;
      float grain=sin(l.x*271.+sin(l.y*9.))*sin(l.x*118.);
      diffuseColor.rgb*=1.19-.73*lip.y+.061*grain;
      diffuseColor.rgb*=.22+.78*smoothstep(.02,.114,abs(l.y));
      diffuseColor.rgb*=1.-.59*smoothstep(.24,.51,abs(l.x));
      vec2 glint=vec2(l.x-.044,l.y+.234)*vec2(6.,20.);
      diffuseColor.rgb+=vec3(.62,.48,.44)*exp(-dot(glint,glint))*(.45+.52*grain);
    `,
      )
  }
}

// A common curved surface keeps the eyelids, cosmetics and frame in contact.
function socketDepth(x, y) {
  return (
    0.121 -
    4.97 * x * x +
    0.19 * (y - 0.04) +
    0.0015 * Math.exp(-(((x - 0.03) / 0.02) ** 2))
  )
}

function mask(head, s) {
  const rim = [
    [0, 49, 132],
    [28, 66, 124],
    [56, 80, 107],
    [83, 97, 55],
    [79, 54, 77],
    [74, 30, 84],
    [65, 12, 99],
    [46, 8, 113],
    [27, 8, 119],
    [13, 11, 126],
    [7, 21, 134],
    [0, 23, 138],
  ]
  const edge = [
    [9, 35],
    [19, 50],
    [39, 61],
    [62, 70],
    [65, 54],
    [61, 39],
    [54, 29],
    [43, 24],
    [31, 21],
    [21, 22],
    [14, 26],
    [9, 31],
  ]
  const outline = new T.CatmullRomCurve3(
    rim.map(([x, y, z]) => new V((s * x) / 1000, y / 1000, z / 1000)),
    true,
    'catmullrom',
    0,
  )
  const aperture = new T.CatmullRomCurve3(
    edge.map(([x, y]) => new V((s * x) / 1000, y / 1000, 0)),
    true,
    'catmullrom',
    0.43,
  )
  const point = (u) => {
    const p = aperture.getPoint(u)
    p.z = socketDepth(Math.abs(p.x), p.y) + 0.0021
    return p
  }
  const shell = grid(96, 12, (u, v) => {
    const p = point(u).lerp(outline.getPoint(u), v)
    const bevel =
      Math.min(v * 10, 1, (1 - v) * 10) * 0.0016 + 0.0007 * sin(PI * v)
    p.z += bevel * T.MathUtils.smoothstep(Math.abs(p.x), 0, 0.012)
    return p.toArray()
  })
  const recess = grid(96, 2, (u, v) => {
    const p = point(u)
    p.z -= v * 0.003
    return p.toArray()
  })
  mount(head, mergeGeometries([shell, recess]), 0x1e1c26, 0.39, 0.36)
  // The border follows the perimeter and stops at the nose bridge.
  const trim = new T.CatmullRomCurve3(outline.points, false, 'catmullrom', 0)
  mount(
    head,
    new T.TubeGeometry(trim, 110, 0.00087, 6, false),
    0x090912,
    0.3,
    0.38,
  )
  const skin = grid(96, 21, (u, v) => {
    const p = aperture.getPoint(u)
    const x = 0.035 + (s * p.x - 0.035) * v,
      y = 0.042 + (p.y - 0.042) * v
    return [s * x, y, socketDepth(x, y)]
  })
  const colors = []
  const a = skin.attributes.position
  for (let i = 0; i < a.count; i++) {
    const x = Math.abs(a.getX(i)),
      y = a.getY(i)
    const t = (x - 0.014) / 0.043
    const d = (y - 0.0385 - 0.005 * t) / 0.012
    const shadow = Math.exp(-d * d * 0.83 - (t - 0.76) ** 2 * 1.15)
    const crease = Math.exp(-(((d - 0.99) / 0.24) ** 2) - (t - 0.57) ** 2 * 4)
    const warm = Math.exp(-(((d + 0.86) / 0.21) ** 2) - (t - 0.4) ** 2 * 8)
    const c = new T.Color(0xe1a18a).lerp(
      new T.Color(0x35152b),
      Math.min(1, shadow * 1.26 + crease * 0.55),
    )
    c.lerp(new T.Color(0xffc796), warm * 0.45).multiplyScalar(
      1 - 0.42 * (i / a.count) ** 8,
    )
    colors.push(c.r, c.g, c.b)
  }
  skin.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  mount(head, skin, 0xffffff, 0.6, 0)
}

function eye(head, s) {
  const lid = (u, v) => {
    const x = 0.015 + 0.04 * u,
      h = sin(PI * u) ** 0.82
    const y = 0.0385 + 0.005 * u + (0.0009 + 0.00545 * v) * h
    return [
      s * x,
      y,
      socketDepth(x, y) + 0.0007 + 0.003 * h * (1 - 0.6 * v * v),
    ]
  }
  const cornea = mount(
    head,
    grid(38, 14, (u, v) => lid(u, 2 * v - 1)),
    0xd7beb5,
    0.36,
    0,
  )
  cornea.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 pupil;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n pupil=position.xy;',
      )
    shader.fragmentShader =
      'varying vec2 pupil;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      vec2 d=(vec2(abs(pupil.x),pupil.y)-vec2(.0335,.0427))/.0077;
      float r=length(d),a=atan(d.y,d.x);
      vec3 iris=mix(vec3(.024,.045,.058),vec3(.194,.4,.397),.46-.43*d.y+.14*sin(43.*a)+.09*cos(78.*a));
      iris*=1.-.85*smoothstep(.74,.99,r);
      iris=mix(vec3(.004,.006,.011),iris,smoothstep(.41,.5,r));
      diffuseColor.rgb=mix(iris,diffuseColor.rgb,smoothstep(.965,1.035,r));
      diffuseColor.rgb*=.81-.38*smoothstep(-.13,.64,d.y-.14*d.x);
      diffuseColor.rgb+=vec3(1.45)*(1.-smoothstep(.09,.18,length(d-vec2(sign(pupil.x)*.31,.21))));
      diffuseColor.rgb+=vec3(.54)*(1.-smoothstep(.02,.1,length(d+vec2(sign(pupil.x)*.49,.32))));
    `,
      )
  }
  const brow = grid(38, 4, (u, v) => {
    const x = 0.014 + 0.046 * u,
      y = 0.048 + 0.008 * sin(u * 2.46) + 0.0078 * v * (1 - u * u)
    return [s * x, y, socketDepth(x, y) + 0.00086]
  })
  mount(head, brow, 0x351e22, 0.72, 0)
  const liner = []
  for (const sign of [-1, 1]) {
    liner.push(
      grid(36, 3, (u, v) => {
        const p = lid(u, sign)
        p[1] += sign * (0.0004 + (sign === 1 ? 0.0051 : 0.0014) * u) * v
        p[2] += 0.0003 + v * 0.00055
        p[0] += s * (sign === 1 ? 0.0068 : 0.0009) * u ** 5 * v
        return p
      }),
    )
  }
  mount(head, mergeGeometries(liner), 0x130d1c, 0.65, 0)
  const lashes = []
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 16; j++) {
      const t = 0.3 + j * 0.045
      const [x, y, z] = lid(t, sign)
      const n = (sign === 1 ? 1 : 0.38) * (0.84 + 0.16 * cos(j * 8.9))
      lashes.push(
        strand(
          [
            [x, y, z],
            [x + s * 0.002 * n, y + sign * 0.0036 * n, z + 0.002],
            [x + s * (0.003 + t * 0.005) * n, y + sign * 0.0066 * n, z + 0.003],
          ],
          sign === 1 ? 0.0011 : 0.00043,
          0.0005,
          5,
          5,
          1.1,
        ),
      )
    }
  }
  mount(head, mergeGeometries(lashes), 0x160d18, 0.62, 0.01)
}

// The crown is a continuous surface. Its longitudinal fibres converge at
// the tie, with a separate pair of parted locks in front of each ear.
function locksGeometry(detail) {
  const locks = []
  function finish(g, stride, span, tone) {
    const { uv, position: p } = g.attributes
    // Interpolated fibre directions keep the satin highlight continuous
    // across the triangles of each curved lock.
    const shade = [],
      flow = []
    const a = new V(),
      b = new V()
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i)
      const color = tone(u, v, p.getX(i))
      shade.push(color, color, color)
      a.fromBufferAttribute(p, i < stride ? i : i - stride)
      b.fromBufferAttribute(p, i + stride >= p.count ? i : i + stride)
      flow.push(...b.sub(a).normalize().toArray())
      uv.setX(i, u * span)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(shade, 3))
    g.setAttribute('flow', new T.Float32BufferAttribute(flow, 3))
    locks.push(g)
  }
  const smooth = T.MathUtils.smoothstep
  const sections = detail ? 128 : 48
  const crown = grid(sections, detail ? 28 : 15, (u, v) => {
    const a = 2 * PI * u
    const t =
      (1 - v) *
        (1.65 + 0.08 * cos(a) + 0.04 * cos(3 * a) + 0.04 * sin(5 * a) ** 2) +
      0.23 * v
    const r =
      sin(t) *
      (0.75 + 0.25 * smooth(v, 0, 0.1)) *
      (1 + 0.008 * cos(13 * a) + 0.006 * sin(21 * a + v * 4))
    const h = cos(t),
      b = cos(a) * r
    return [
      0.103 * r * sin(a),
      0.051 + 0.142 * (0.8 * h + 0.6 * b),
      0.006 + 0.138 * (0.8 * b - 0.6 * h),
    ]
  })
  finish(
    crown,
    sections + 1,
    6,
    (u, v, x) =>
      (0.048 + 0.85 * smooth(Math.abs(x) + 0.087 * v, 0.019, 0.115)) *
      (0.82 + 0.09 * cos(66 * u) + 0.05 * cos(139 * u)) *
      (0.32 + 0.68 * smooth(v, 0, 0.16)),
  )
  // Control points and lock radii are in millimetres in head space.
  function lock(path, w, d, cut, tone, span = 1) {
    const fine = w < 3
    const n = detail ? (fine ? 28 : w > 25 ? 64 : 44) : 18,
      ribs = fine ? 4 : detail ? 18 : 9
    const g = strand(
      path.map((p) => p.map((c) => c * 0.001)),
      0.001 * w,
      0.001 * d,
      n,
      ribs,
      cut,
    )
    const uv = []
    for (let j = 0; j <= n; j++)
      for (let i = 0; i < ribs; i++) uv.push(i / ribs, j / n)
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    finish(g, ribs, span, tone)
  }
  for (const s of [-1, 1]) {
    const count = detail ? 24 : 4
    for (let i = 0; i < count; i++) {
      const f = i < 4 ? i / 3 : (i - 4) / (count - 5)
      const phase = sin(i * 4.37 + 0.42 * s),
        fly = i >= 4
      const out = fly ? 12 + phase * 5.5 : 0
      const size = fly ? 0.39 + 0.2 * phase : 14.8 - 6.4 * f
      lock(
        [
          [-s * 2, 106 + 16 * f, 108 - 17 * f],
          [s * (10 + 2 * f), 119 + 16 * f, 120 - 17 * f + out],
          [s * (32 + 10 * f), 126 + 15 * f + 2 * s, 126 - 25 * f + out],
          [s * (53 + 12 * f), 119 + 11 * f + s * 3, 126 - 27 * f + out],
          [s * (70 + 16 * f), 93 + 8 * f, 119 - 28 * f + out],
          [s * (81 + 16 * f), 46 + 5 * f, 98 - 22 * f + out],
          [s * (80 + 14 * f + phase * 3), 0, 95 - 25 * f + out],
          [s * (73 + 13 * f + s * 2), -48, 109 - 24 * f + out * 0.65],
          [
            s * (79 + 9 * f + phase * 6 + s * 2),
            -85 + s * 10 - 16 * f + phase * 12,
            123 - 28 * f,
          ],
        ],
        size,
        size * 0.86,
        2.9,
        (u, v) =>
          (0.058 + 0.94 * smooth(v, 0.155, 0.49)) * (0.82 + 0.16 * phase),
        fly ? 0.06 : 1,
      )
    }
  }
  const count = detail ? 42 : 15
  for (let i = 0; i < count; i++) {
    const a = i * 2.4,
      x = sin(a),
      z = cos(a),
      j = sin(4.16 * i)
    const long = 500 + 61 * j
    const w = i < 14 ? 30 : i < 28 ? 10 + 5 * j : 0.51 + 0.24 * j
    lock(
      [
        [0, 136, -65],
        [3 + 7 * x, 165 + 7 * z, -104],
        [18 + 32 * x, 153 + 32 * z, -156 - 5 * j],
        [55 + 52 * x + 14 * j, 56 + 40 * z, -183 + 46 * z],
        [98 + 68 * x + 22 * j, -64 + 22 * j, -169 + 43 * z],
        [80 + 70 * x + 14 * j, -182 + 26 * z, -210 + 48 * z],
        [24 + 67 * x - 21 * j, -long * 0.66, -235 + 54 * z],
        [46 + 60 * x + 25 * j, -long * 0.85, -247 + 51 * z],
        [78 + 54 * x + 22 * j, -long, -238 + 47 * z + 22 * j],
      ],
      w,
      w * 0.87,
      3.2,
      (u, v) => (0.22 + 0.64 * smooth(v, 0.07, 0.33)) * (0.78 + 0.22 * j),
      w / 18,
    )
  }
  // A wrapped tie compresses the hair as the tail leaves the crown.
  const rings = detail ? 48 : 22
  const tie = grid(rings, 10, (u, v) => {
    const r = 0.039 + 0.002 * cos(v * 6 * PI)
    const y = r * cos(2 * PI * u),
      t = 0.024 * v
    return [
      r * sin(2 * PI * u),
      0.151 + 0.75 * y + 0.66 * t,
      -0.089 + 0.66 * y - 0.75 * t,
    ]
  })
  finish(tie, rings + 1, 2, (u, v) => 0.025 + 0.2 * cos(v * PI) ** 12)
  return mergeGeometries(locks)
}
function silverHair(head, geometry) {
  const hair = mount(head, geometry, 0xf9f6ff, 0.56, 0.04)
  const material = hair.material
  const time = { value: 0 },
    speed = { value: 0 }
  hair.material.onBeforeCompile = (s) => {
    s.uniforms.hairTime = time
    s.uniforms.hairLift = speed
    s.vertexShader =
      'attribute vec3 flow;varying vec3 hairFlow;varying vec2 silk;uniform float hairTime;uniform float hairLift;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        [
          '#include <begin_vertex>',
          'hairFlow=mat3(modelViewMatrix)*flow;silk=uv;float w=smoothstep(.012,.48,-position.y);',
          'float t=hairTime*1.86+position.y*13.+position.x*6.;',
          'transformed.x+=w*(.014+.03*hairLift)*sin(t);',
          'transformed.z-=w*(.015*sin(t*.55)+.315*hairLift);',
          'transformed.y+=w*(.011*cos(t)+.24*hairLift);',
        ].join('\n'),
      )
    s.fragmentShader =
      'varying vec3 hairFlow;varying vec2 silk;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        [
          '#include <color_fragment>',
          'float linePhase=6.28318*silk.x+.033*sin(17.*silk.y);',
          'float grain=.18*cos(linePhase*31.)+.16*cos(linePhase*43.)+.095*sin(linePhase*57.);',
          'float shine=.91+.09*cos(linePhase*5.)+.09*sin(linePhase*13.)+grain/(1.+pow(fwidth(linePhase)*13.,2.));',
          'vec3 fiber=normalize(hairFlow);',
          'vec3 halfVector=normalize(normalize(vViewPosition)+vec3(.4,.75,.55));',
          'float glint=dot(fiber,halfVector)+.036*sin(linePhase*4.);',
          'float satin=exp(-22.*glint*glint);',
          'diffuseColor.rgb*=shine*vec3(.96,.985,1.04)*(.88+.4*satin);',
        ].join('\n'),
      )
  }
  const update = (p, t) => {
    time.value = t
    speed.value = Math.min(1, Math.hypot(p.vx, p.vz) / 36)
  }
  update.dispose = () => material.dispose()
  return update
}

// Only the hair uniforms vary per fighter. The dense static meshes and
// their materials can be shared by portraits, players and their echoes.
const outfits = new Map()
export function catGear(bones, detail) {
  sculptFace(bones)
  if (!outfits.has(detail)) {
    const parts = {}
    for (const name of ['head', 'hand_l', 'hand_r', 'spine_03']) {
      parts[name] = new T.Group()
      parts[name].position.copy(bones[name].position)
    }
    buildGear(parts, detail)
    outfits.set(detail, { parts, locks: locksGeometry(detail) })
  }
  const { parts, locks } = outfits.get(detail)
  for (const [name, group] of Object.entries(parts))
    for (const part of group.children) bones[name].add(part.clone())
  return silverHair(bones.head, locks)
}
function buildGear(bones, detail) {
  const head = bones.head,
    fur = []
  lips(head)
  for (const s of [-1, 1]) {
    mask(head, s)
    eye(head, s)
    // Sculpt along the neckline rather than hanging a strip in front of it.
    const edge = [
      [s * 0.018, 0.222, 0.132],
      [s * 0.049, 0.264, 0.107],
      [s * 0.078, 0.312, 0.073],
      [s * 0.099, 0.347, 0.023],
      [s * 0.081, 0.351, -0.061],
      [s * 0.025, 0.346, -0.084],
    ]
    fur.push(strand(edge, 0.036, 0.031, 15, 12, 5))
    const neckline = new T.CatmullRomCurve3(edge.map((p) => new V(...p)))
    const tufts = detail ? 104 : 22
    for (let j = 0; j < tufts; j++) {
      const t = j / tufts,
        o = neckline.getPoint(t)
      const r = 0.017 + 0.009 * cos(j * 8.4)
      fur.push(
        strand(
          [
            o.toArray(),
            [o.x + s * r * 0.6, o.y + 0.01, o.z + 0.014],
            [
              o.x + s * (r + 0.018 + 0.009 * sin(j * 11)),
              o.y + 0.014 + 0.011 * cos(j * 4.455),
              o.z + 0.023 + 0.016 * sin(j * 0.86),
            ],
          ],
          0.019,
          0.019,
          5,
          7,
          1.8,
        ),
      )
    }
    // Blend tuft normals with their underlying collar surface, creating a soft
    // diffuse edge while preserving the outer silhouette.
    for (const g of fur.slice(-tufts)) {
      const normal = g.attributes.normal,
        pos = g.attributes.position
      const root = new V()
      for (let i = 0; i < 7; i++) root.add(new V().fromBufferAttribute(pos, i))
      root.multiplyScalar(1 / 7)
      for (let i = 0; i < pos.count; i++) {
        const n = new V().fromBufferAttribute(normal, i)
        const outward = new V()
          .fromBufferAttribute(pos, i)
          .sub(root)
          .normalize()
        if (n.dot(outward) < 0) n.negate()
        const smooth = n.lerp(outward, 0.76).normalize()
        normal.setXYZ(i, smooth.x, smooth.y, smooth.z)
      }
    }
    const hand = bones[s === 1 ? 'hand_l' : 'hand_r']
    const wrist = [],
      dir = hand.position.clone().normalize(),
      h = new V(0, 0, 1).cross(dir).normalize(),
      k = dir.clone().cross(h).normalize()
    const point = (a, r, z) =>
      h
        .clone()
        .multiplyScalar(cos(a) * r)
        .addScaledVector(k, sin(a) * r)
        .addScaledVector(dir, z)
        .toArray()
    for (let j = 0; j < 23; j++) {
      const a = (j / 23) * 2 * PI
      wrist.push(
        strand(
          [
            point(a, 0.025, -0.072),
            point(a, 0.052, -0.041),
            point(
              a + 0.08,
              0.068 + 0.013 * cos(j * 2),
              0.006 + 0.026 * sin(j * 4),
            ),
          ],
          0.019,
          0.022,
          6,
          7,
          2.35,
        ),
      )
    }
    mount(hand, mergeGeometries(wrist), 0xf4f8ff)
  }
  mount(bones.spine_03, mergeGeometries(fur), 0xf7fbff, 0.55, 0.05)
  const pull = mount(
    bones.spine_03,
    new T.TorusGeometry(0.02, 0.0034, 8, 32),
    0xc4c9d0,
    0.25,
    0.74,
  )
  pull.position.set(0, 0.207, 0.153)
  mount(
    bones.spine_03,
    new T.BoxGeometry(0.011, 0.021, 0.014),
    0xd1d2d6,
    0.21,
    0.75,
  ).position.set(0, 0.229, 0.151)
}
