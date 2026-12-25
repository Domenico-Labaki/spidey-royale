import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { smooth } from './choreography.js'

const { sin, cos, PI } = Math
const V = T.Vector3
const clamp = T.MathUtils.clamp
const steps = 26
const thread = new T.MeshBasicMaterial({
  side: T.DoubleSide,
  vertexColors: true,
})
const steel = new T.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.58,
  roughness: 0.29,
})
const shaft = new V(0, 1, 0)
const parts = []
function finish(g, color) {
  const shade = new T.Color(color),
    colors = new Float32Array(3 * g.attributes.position.count)
  for (let j = 0; j < colors.length; j += 3) shade.toArray(colors, j)
  g.setAttribute('color', new T.BufferAttribute(colors, 3))
  parts.push(g)
}

// Three recurved tines fold back from the silver nose. All grapnels
// share a single indexed mesh, including the ferrules and steel collar.
function grapnel() {
  finish(
    new T.CylinderGeometry(0.029, 0.014, 0.29, 10).translate(0, -0.15, 0),
    0x23344d,
  )
  for (const y of [-0.26, -0.16, -0.08])
    finish(
      new T.CylinderGeometry(0.04, 0.038, 0.03, 12).translate(0, y, 0),
      0x9fcbf3,
    )
  finish(new T.ConeGeometry(0.049, 0.082, 10).translate(0, -0.04, 0), 0xe8fcff)
  for (let j = 0; j < 3; j++) {
    const angle = (2 * PI * j) / 3
    const claw = new T.CatmullRomCurve3([
      new V(0.01, -0.082, 0),
      new V(0.1, -0.062, 0),
      new V(0.145, -0.125, 0),
      new V(0.114, -0.19, 0),
      new V(0.073, -0.217, 0),
    ])
    const tine = new T.TubeGeometry(claw, 12, 0.024, 7, false)
    const pos = tine.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const u = Math.floor(i / 8) / 12,
        p = claw.getPointAt(u)
      const v = new V().fromBufferAttribute(pos, i).lerp(p, u ** 3)
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    finish(tine.rotateY(angle), 0xe4efff)
  }
  const result = mergeGeometries(parts)
  parts.length = 0
  return result
}
let hook, winch
// Place the cable reel just behind the fur cuff, on the forearm axis.
// The model is shared across both arms, the portrait and remote fighters.
export function fitWinch(fore, hand) {
  if (!winch) {
    finish(new T.CylinderGeometry(0.064, 0.06, 0.124, 14), 0x15283e)
    for (const y of [-0.05, 0.05])
      finish(
        new T.CylinderGeometry(0.068, 0.068, 0.019, 14).translate(0, y, 0),
        0xa4bfce,
      )
    for (let i = -2; i <= 2; i++)
      finish(
        new T.TorusGeometry(0.063, 0.005, 6, 12)
          .rotateX(Math.PI / 2)
          .translate(0, i * 0.013, 0),
        0x648eb7,
      )
    winch = mergeGeometries(parts)
    parts.length = 0
  }
  const mount = new T.Mesh(winch, steel)
  mount.position.copy(hand.position).multiplyScalar(0.61)
  mount.quaternion.setFromUnitVectors(shaft, mount.position.clone().normalize())
  fore.add(mount)
}
// Webbing and winch cable use shaded camera-facing strips with a bright
// core and dark selvedges. The tendril has a full irregular cross section.
const colors = [
  [0x355372, 0xebffff, 0xffffff, 0x2d506e],
  [0x101622, 0x344960, 0xf8ffff, 0x7a96b4, 0x0b1826],
  [
    0x0d1021, 0x030412, 0x282043, 0x060516, 0xb6c5ff, 0x231d55, 0x070719,
    0x302f5a,
  ],
]
const profiles = [
  [-1, -0.46, 0.46, 1],
  [-1, -0.49, 0.09, 0.47, 1],
]
export function strand(k) {
  const geo = new T.BufferGeometry()
  const pigment = colors[k] || colors[0]
  const count = pigment.length
  const pos = new T.BufferAttribute(
    new Float32Array((steps + 1) * count * 3),
    3,
  )
  geo.setAttribute('position', pos.setUsage(T.DynamicDrawUsage))
  const shades = pigment.map((c) => new T.Color(c)),
    tint = [],
    indices = []
  for (let i = 0; i <= steps; i++) {
    for (const shade of shades) tint.push(shade.r, shade.g, shade.b)
    if (!i) continue
    for (let j = 0; j < (k === 2 ? count : count - 1); j++) {
      const u = count * i + j,
        v = count * i + ((j + 1) % count)
      indices.push(u - count, u, v, u - count, v, v - count)
    }
  }
  geo.setIndex(indices)
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  const web = new T.Mesh(geo, thread)
  web.kind = k
  web.frustumCulled = web.visible = false
  if (k === 1) {
    hook ??= grapnel()
    web.hook = new T.Mesh(hook, steel)
    web.add(web.hook)
  }
  return web
}

const axis = new V(),
  across = new V(),
  dip = new V(),
  knot = new V(),
  origin = new V()
export function drawCable(
  line,
  socket,
  end,
  cast,
  side,
  camera,
  h,
  motion,
  time,
) {
  const { fraction, reel, draw, zip } = cast
  line.visible = !!end && fraction > 0
  if (!line.visible) return
  const attr = line.geometry.attributes.position
  socket.getWorldPosition(origin)
  axis.subVectors(end, origin)
  across.subVectors(camera.position, origin).cross(axis).normalize()
  if (!across.lengthSq()) across.setFromMatrixColumn(camera.matrixWorld, 0)
  dip.crossVectors(axis, across).normalize()
  const eye = camera.matrixWorldInverse.elements
  const pixel = 2 / (h * camera.projectionMatrix.elements[5])
  const pulse = motion ? time * 9 : 0
  const reach = axis.length() * fraction
  const ripple = !motion
    ? 0
    : (reel ? 0.17 : draw ? 0.12 : 0) * sin(PI * fraction) +
      (zip ? 0.052 * smooth((zip - 0.6) / 0.4) : 0)
  // The initial load sends a short transverse pulse along both strands.
  // It dies away before the stop. The wrist and anchor never move off-line.
  const age = motion ? cast.braceAge : 0
  const shock = age > 0 && age < 0.58 ? sin((PI * age) / 0.58) : 0
  const kind = line.kind
  const profile = profiles[kind] || profiles[0]
  const taut = kind === 1
  // Ends stay fixed, with slack traveling down the cast and back on
  // retrieval. Only the symbiote keeps writhing while it bears weight.
  for (let i = 0; i <= steps; i++) {
    const f = i / steps,
      u = f * f,
      bend = sin(PI * u)
    knot.copy(origin).addScaledVector(axis, fraction * u)
    if (shock) {
      const front = age * 2.55 - u
      const wave = shock * bend * Math.exp(-7 * front * front)
      knot.addScaledVector(dip, wave * 0.13 * sin(front * 15))
    }
    if (kind === 2) {
      const distance = reach * u
      const phase = PI * (f * 6 - 2 * fraction) - pulse
      const curl =
        (1 - Math.exp(-distance * 2)) * (1 - u) * (0.075 + 0.91 * ripple)
      knot
        .addScaledVector(across, side * curl * cos(phase))
        .addScaledVector(dip, curl * sin(phase))
      const thickness =
        (0.043 - 0.025 * f) * (1 + 0.21 * sin(11 * PI * f - pulse))
      for (let j = 0; j < 8; j++) {
        const theta = (PI * j) / 4 + f * 11 + 0.38 * sin(phase)
        const radius = thickness * (j % 2 ? 0.79 : 1.09)
        const x = radius * cos(theta),
          y = radius * sin(theta)
        attr.setXYZ(
          8 * i + j,
          knot.x + across.x * x + dip.x * y,
          knot.y + across.y * x + dip.y * y,
          knot.z + across.z * x + dip.z * y,
        )
      }
      continue
    }
    if (taut) knot.y -= bend * ripple * 0.34
    else if (ripple) {
      const wave = PI * (u * 4 - (zip || fraction) * 3)
      knot
        .addScaledVector(across, side * ripple * bend * cos(wave))
        .addScaledVector(dip, ripple * bend * sin(wave))
    }
    const depth = -(
      eye[2] * knot.x +
      eye[6] * knot.y +
      eye[10] * knot.z +
      eye[14]
    )
    const width =
      clamp(pixel * depth, 0.002, 0.037) *
      ((taut ? 2.12 : zip || cast.brace ? 1.9 : 1.46) + 0.48 * shock - 0.52 * u)
    for (let j = 0; j < profile.length; j++) {
      const d = width * profile[j]
      attr.setXYZ(
        profile.length * i + j,
        knot.x + across.x * d,
        knot.y + across.y * d,
        knot.z + across.z * d,
      )
    }
  }
  if (line.hook) {
    line.hook.position.copy(knot)
    line.hook.scale.setScalar(
      clamp(pixel * knot.distanceTo(camera.position) * 29, 0.7, 2.6),
    )
    line.hook.quaternion.setFromUnitVectors(shaft, axis.normalize())
    if (motion && fraction < 1) line.hook.rotateY(PI * 2 * fraction)
  }
  attr.needsUpdate = true
}
