import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const { sin, cos, sqrt, PI } = Math
const V = T.Vector3
function build(q, g, c, rough = 0.45, metal = 0.19) {
  const m = new T.Mesh(
    g,
    new T.MeshStandardMaterial({
      color: c,
      side: T.DoubleSide,
      roughness: rough,
      metalness: metal,
    }),
  )
  q.add(m)
  return m
}
function smooth(points, n = 40) {
  return new T.CatmullRomCurve3(points.map((a) => new V(...a))).getPoints(n)
}
function wire(points, r, n = 28) {
  return new T.TubeGeometry(
    new T.CatmullRomCurve3(points.map((p) => new V(...p))),
    n,
    r,
    4,
    false,
  )
}
function patch(q, pts, depth, c, offset) {
  const x0 = pts.reduce((n, p) => n + p[0], 0) / pts.length,
    y0 = pts.reduce((n, p) => n + p[1], 0) / pts.length
  const arr = [],
    ix = [],
    N = pts.length
  for (let j = 0; j <= 6; j++) {
    const f = j / 6
    for (let i = 0; i < N; i++) {
      const p = pts[i],
        x = x0 + (p[0] - x0) * f,
        y = y0 + (p[1] - y0) * f
      arr.push(x, y, depth(x, y) + offset + (1 - f * f) * 0.004)
      const b = i + j * N,
        k = ((i + 1) % N) + j * N
      if (j) ix.push(b - N, k - N, b, b, k - N, k)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(arr, 3))
  g.setIndex(ix)
  g.computeVertexNormals()
  return build(q, g, c, 0.33, 0.26)
}
const masks = new Map()
export function webMask(head, detail) {
  if (!masks.has(detail)) masks.set(detail, makeMask(detail))
  head.add(masks.get(detail).clone())
}
function makeMask(detail) {
  const head = new T.Group()
  head.scale.set(1.06, 0.89, 0.946)
  head.position.y = 0.001
  const shape = smooth(
    [
      [0, -0.125, 0.086],
      [0.038, -0.121, 0.073],
      [0.069, -0.098, 0.043],
      [0.084, -0.047, 0.017],
      [0.096, 0.018, 0.005],
      [0.092, 0.093, 0.004],
      [0.071, 0.144, -0.002],
      [0.029, 0.173, -0.008],
      [0, 0.177, -0.01],
    ],
    60,
  )
  function ring(y) {
    let n = 1
    while (n < shape.length - 1 && shape[n].y < y) n++
    return shape[n - 1]
      .clone()
      .lerp(shape[n], (y - shape[n - 1].y) / (shape[n].y - shape[n - 1].y))
  }
  function polar(a, y, e = 0) {
    const p = ring(y),
      r = p.x + e
    return [
      r * sin(a),
      y,
      p.z +
        r * 1.29 * cos(a) +
        Math.max(0, cos(a)) ** 16 *
          0.009 *
          Math.exp(-((y + 0.005) ** 2) / 0.0007),
    ]
  }
  const depth = (x, y) =>
    polar(Math.asin(T.MathUtils.clamp(x / ring(y).x, -0.995, 0.995)), y)[2]
  const arr = [],
    ix = [],
    N = detail ? 72 : 40
  for (let j = 0; j < shape.length; j++)
    for (let i = 0; i < N; i++) {
      const a = (i * 2 * PI) / N,
        p = shape[j]
      arr.push(...polar(a, p.y))
      const b = i + j * N,
        k = ((i + 1) % N) + j * N
      if (j) ix.push(b - N, k - N, b, b, k - N, k)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(arr, 3))
  geo.setIndex(ix)
  geo.computeVertexNormals()
  const mask = build(head, geo, 0xc61928, 0.48, 0.13)
  mask.material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <color_fragment>',
      'diffuseColor.rgb*=.927+.113*fract(sin(dot(gl_FragCoord.xy,vec2(3.1899,12.744)))*18336.3);',
    )
  }
  const web = []
  for (let i = 0; i < 18; i++)
    web.push(
      wire(
        shape.slice(1, -1).map((p) => polar((i * PI) / 9, p.y, 0.00078)),
        0.00124,
        detail ? 36 : 18,
      ),
    )
  for (let j = -4; j <= 5; j++) {
    const pts = []
    for (let i = 0; i <= 108; i++)
      pts.push(
        polar((i * PI) / 54, j * 0.028 + 0.0055 * cos((i * PI) / 3), 0.00072),
      )
    web.push(wire(pts, 0.00124, detail ? 132 : 72))
  }
  build(head, mergeGeometries(web), 0x28172a, 0.31, 0.62)
  for (const s of [-1, 1]) {
    const poly = [
      [0.009, 0.034],
      [0.028, 0.041],
      [0.053, 0.057],
      [0.079, 0.077],
      [0.085, 0.082],
      [0.082, 0.055],
      [0.079, 0.032],
      [0.069, 0.011],
      [0.057, 0.002],
      [0.04, -0.002],
      [0.025, 0.003],
      [0.016, 0.015],
    ].map(([x, y]) => [s * x, y])
    patch(head, poly, depth, 0x060813, 0.0043)
    const glass = patch(
      head,
      poly.map(([x, y]) => [
        0.046 * s + (x - 0.046 * s) * 0.814,
        0.029 + (y - 0.029) * 0.791,
      ]),
      depth,
      0xe9f8ff,
      0.0083,
    )
    glass.material.emissive.set(0x8194a0)
  }
  return head
}
export { catGear } from './cat.js'
