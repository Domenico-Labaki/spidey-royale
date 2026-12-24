import * as T from 'three'
import defs from './bones.json' with { type: 'json' }
import { textile } from './suit.js'
import { sculpt } from './sculpt.js'
import { webMask, catGear } from './masks.js'
import { equipVenom } from './venom.js'
import { equipGoblin } from './goblin.js'
import { traversal } from './traversal.js'
const { sin, cos } = Math,
  V = T.Vector3,
  Q = T.Quaternion
const data = await (
  await fetch(import.meta.env.BASE_URL + 'suit.bin')
).arrayBuffer()
const [count, indices] = new Uint32Array(data, 0, 2)
const pool = new Map()
function outfit(k) {
  if (pool.has(k)) return pool.get(k)
  const shape = k === 1 ? 1 : k === 2 ? 2 : 0
  const pos = new Float32Array(
    new Int16Array(data, 8 + 6 * count * shape, count * 3),
  ).map((v) => v / 10000)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  const index = new Uint16Array(data, 8 + 26 * count, indices)
  if (k === 1 || k === 4) g.setIndex(new T.BufferAttribute(index, 1))
  else {
    const tris = []
    for (let i = 0; i < indices; i += 3) {
      const a = index[i],
        b = index[i + 1],
        c = index[i + 2]
      if ((pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3 < 1.756)
        tris.push(a, b, c)
    }
    g.setIndex(tris)
  }
  g.setAttribute(
    'skinIndex',
    new T.Uint8BufferAttribute(
      new Uint8Array(data, 8 + 18 * count, count * 4),
      4,
    ),
  )
  const weights = new Float32Array(
    new Uint8Array(data, 8 + 22 * count, count * 4),
  )
  for (let i = 0; i < weights.length; i += 4) {
    const sum =
      weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3] || 1
    for (let j = 0; j < 4; j++) weights[i + j] /= sum
  }
  g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  sculpt(g, k)
  g.computeVertexNormals()
  const entry = { geo: g, material: textile(k), shape }
  pool.set(k, entry)
  return entry
}
let torchModel
function lamp(hand) {
  torchModel ??= buildLamp()
  const q = torchModel.clone()
  hand.add(q)
  return q
}
function buildLamp() {
  const q = new T.Group()
  const grip = new T.Mesh(
    new T.CylinderGeometry(0.016, 0.021, 0.48, 9),
    new T.MeshStandardMaterial({ color: 0x744526 }),
  )
  grip.rotation.x = 0.63
  q.add(grip)
  for (let j = 0; j < 4; j++) {
    const m = new T.Mesh(
      new T.OctahedronGeometry(0.078 - j * 0.009),
      new T.MeshBasicMaterial({
        color: [0xff5a14, 0xffbd32, 0xffe069, 0xff8626][j],
      }),
    )
    m.position.set(0.034 * sin(j * 2), 0.28 + j * 0.018, 0.156 + 0.03 * cos(j))
    q.add(m)
  }
  q.position.set(0.046, -0.087, 0.077)
  q.visible = false
  return q
}
// A standing rig is about 1.93 local units tall. At street scale the head
// sits just above a cab roof and the feet clear the raised paving.
// Portraits are rendered in a separate, unscaled scene.
export const fighterScale = 0.52
export const henchmanScale = 0.48

// Three normally propagates world transforms through hidden subtrees.
// Every rig root recomposes its matrix when it becomes visible again.
class FighterRoot extends T.Group {
  updateMatrixWorld(force) {
    if (this.visible) super.updateMatrixWorld(force)
  }
}
export function rig(k, bandit = false, detail = false) {
  if (bandit) k = 4
  const { geo, material, shape } = outfit(k),
    root = new FighterRoot(),
    body = new T.Group()
  root.add(body)
  const bones = {},
    pivots = {}
  for (const [name, _, ...poses] of defs) {
    bones[name] = new T.Bone()
    bones[name].name = name
    pivots[name] = new V(...poses[shape])
  }
  for (const [name, parent] of defs) {
    const bone = bones[name]
    bone.position.copy(pivots[name])
    if (parent) {
      bones[parent].add(bone)
      bone.position.sub(pivots[parent])
    } else body.add(bone)
  }
  const skin = new T.SkinnedMesh(geo, material)
  skin.frustumCulled = false
  body.add(skin)
  root.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(Object.values(bones))
  skin.bind(skeleton)
  const { pelvis, spine_01, spine_02, spine_03, neck_01, head } = bones
  let update = null
  if (k === 0) webMask(head, detail)
  if (k === 1) update = catGear(bones, detail)
  if (k === 2) update = equipVenom(bones, body, detail)
  if (k === 3) update = equipGoblin(bones, body, detail)
  if (k === 2) body.scale.set(1.24, 1.08, 1.17)
  if (k === 1) body.scale.set(0.97, 0.973, 0.98)
  const flame = bandit ? null : lamp(bones.hand_r)
  const sides = [-1, 1].map((s) => {
    const key = s === 1 ? 'l' : 'r'
    const [arm, fore, fist, leg, shin, foot] = [
      'upperarm',
      'lowerarm',
      'hand',
      'thigh',
      'calf',
      'foot',
    ].map((n) => bones[n + '_' + key])
    const shoulder = fore.position.clone().normalize(),
      elbow = fist.position.clone().normalize()
    const armQ = new Q().setFromUnitVectors(shoulder, new V(0, -1, 0))
    const foreQ = new Q().setFromUnitVectors(
      elbow.clone().applyQuaternion(armQ),
      new V(0, -1, 0),
    )
    const legQ = new Q().setFromUnitVectors(
      shin.position.clone().normalize(),
      new V(0, -1, 0),
    )
    const calfQ = new Q().setFromUnitVectors(
      foot.position.clone().normalize().applyQuaternion(legQ),
      new V(0, -1, 0),
    )
    const fingers = []
    for (const digit of ['index', 'middle', 'ring', 'pinky'])
      for (let n = 1; n <= 3; n++)
        fingers.push(bones[digit + '_0' + n + '_' + key])
    return {
      s,
      arm,
      fore,
      fist,
      leg,
      shin,
      foot,
      armQ,
      foreQ,
      legQ,
      calfQ,
      fingers,
    }
  })
  const rot = new Q(),
    angles = new T.Euler()
  const rotate = (bone, x, y, z) => {
    bone.quaternion.premultiply(rot.setFromEuler(angles.set(x, y, z, 'ZXY')))
  }
  const baseHeight = pelvis.position.y
  const inverseArm = new Q()
  const animate = traversal(k, body, bones, sides, baseHeight)
  function portrait(t) {
    const breath = sin(2.2 * t + k)
    pelvis.position.set(
      0,
      baseHeight + 0.008 * breath - [0.12, 0.052, 0.108, 0.132, 0.052][k],
      0.006,
    )
    pelvis.rotation.set(0, -0.34, 0)
    spine_01.rotation.set([0.18, 0.015, 0.224, 0.15, 0][k], 0.04, 0)
    spine_02.rotation.set(0.032 + breath * 0.012, 0.08, -0.078)
    spine_03.rotation.set(k === 2 ? 0.12 : 0.012, 0.203, 0)
    neck_01.rotation.x = -0.1
    head.rotation.set(
      [0.17, 0.24, -0.05, 0.18, 0][k] + breath * 0.025,
      0.12 + 0.084 * sin(0.61 * t),
      0.064,
    )
    for (const {
      s,
      arm,
      fore,
      fist,
      leg,
      shin,
      foot,
      armQ,
      foreQ,
      legQ,
      calfQ,
      fingers,
    } of sides) {
      const l = s < 0
      let ax,
        az,
        bend,
        lx,
        knee,
        stance,
        twist = s * 0.16
      ax = l ? 0.39 : -0.23
      az = s * (0.25 + 0.025 * breath)
      bend = l ? -0.54 : -0.3
      lx = l ? -0.44 : 0.18
      knee = l ? 0.7 : 0.16
      stance = s * 0.268
      if (k === 0) {
        ax = l ? 0.72 : -0.87
        bend = l ? -0.81 : -0.87
        az = s * (l ? 0.53 : 0.56)
        lx = l ? -1.12 : 0.09
        knee = l ? 1.33 : 0.34
        stance = s * 0.24
      }
      if (k === 1) {
        ax = l ? -0.08 : 0.43
        bend = l ? -0.49 : -1.43
        az = s * (l ? 0.23 : 0.51)
        twist = l ? -0.18 : -0.52
        stance = s * 0.105
      }
      if (k === 2) {
        ax = l ? -0.16 : -0.5
        az = s * 0.53
        bend = -0.94
        lx = l ? -0.83 : -0.21
        knee = l ? 1.06 : 0.71
        stance = s * 0.265
      }
      if (k === 3) {
        ax = l ? 0.31 : -0.65
        bend = l ? -0.48 : -1.38
        az = s * (l ? 0.61 : 0.85)
        if (!l) twist = s * 0.68
        lx = -0.74
        knee = 1.1
        stance = s * 0.32
      }
      arm.quaternion.copy(armQ)
      rotate(arm, ax, twist, az)
      fore.quaternion.copy(armQ).multiply(foreQ)
      rotate(fore, bend, s * 0.04, 0)
      fore.quaternion.premultiply(inverseArm.copy(armQ).invert())
      leg.quaternion.copy(legQ)
      rotate(leg, lx, 0, stance)
      shin.quaternion.copy(calfQ)
      rotate(shin, knee, 0, 0)
      foot.rotation.set(-(lx + knee) * 0.73, s * 0.13, -stance * 0.56)
      fist.rotation.set(l ? -0.13 : 0.026, -s * 0.09, -s * 0.04)
      fingers.forEach((f, i) => {
        const closed = k === 0 || (k === 3 && !l)
        f.rotation.set(
          0.1,
          -s * (closed ? 0.27 : 0.08),
          -s * (closed ? 0.91 : 0.16),
        )
      })
    }
  }
  function pose(p, t, menu = false) {
    if (menu) portrait(t)
    else animate(p, t)
    update?.(p, t, menu)
    if (flame) {
      flame.visible = !!p.flame
      if (flame.visible)
        for (let i = 1; i < flame.children.length; i++) {
          const f = flame.children[i]
          f.scale.y = 1.45 + sin(t * 17 + i - 1) * 0.63
          f.rotation.y = t * 3
        }
    }
  }
  function dispose() {
    skeleton.dispose()
    // Costumes and lamp meshes belong to the shared model caches.
    // Release only uniforms/materials created for this individual rig.
    update?.dispose?.()
  }
  return { root, pose, hand: bones.hand_l, dispose }
}
