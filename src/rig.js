import * as T from 'three'
import defs from './bones.json' with { type: 'json' }
import { textile } from './suit.js'
import { sculpt } from './sculpt.js'
import { webMask, catGear } from './masks.js'
import { equipVenom } from './venom.js'
import { equipGoblin } from './goblin.js'
import { clamp } from './island.js'
const { sin, cos, PI } = Math,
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
function lamp(hand) {
  const q = new T.Group()
  hand.add(q)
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
export function rig(k, bandit = false, detail = false) {
  if (bandit) k = 4
  const { geo, material, shape } = outfit(k),
    root = new T.Group(),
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
  // Evaluate a continuous traversal pose from the tether direction, bank and fall speed.
  // Damp at the render rate so streamed poses and local ones follow the same arc.
  let dive = 0,
    lean = 0,
    pump = 0,
    hang = 0,
    lastTime = -1

  function pose(p, t, menu = false) {
    const speed = clamp(Math.hypot(p.vx, p.vz) / 15, 0, 1),
      run = !menu && (p.ground || p.wall) ? speed : 0
    const air = !menu && !p.ground && !p.wall,
      grip = !!p.rope,
      board = k === 3 && (menu || air || p.gliding)
    const wave = sin(t * 13.7),
      breath = sin(2.2 * t + k),
      a = p.action || 0,
      phase = clamp(1 - (p.anim || 0) / (a === 7 ? 0.62 : 0.33), 0, 1)
    const hit = sin(phase ** 0.66 * PI)
    const blend =
      lastTime < 0 || menu
        ? 1
        : 1 - Math.exp(-Math.min(0.12, Math.max(0, t - lastTime)) * 13)
    lastTime = t
    const yaw = p.yaw || 0,
      vy = p.vy || 0
    const side = (p.vx || 0) * cos(yaw) + (p.vz || 0) * sin(yaw)
    const anchor = grip
      ? clamp(
          ((p.rope.x - p.x) * cos(yaw) + (p.rope.z - p.z) * sin(yaw)) / 34,
          -1,
          1,
        )
      : 0
    const free = air && !a && !board
    dive += ((free && !grip ? clamp((-vy - 10) / 38, 0, 1) : 0) - dive) * blend
    lean +=
      ((free ? clamp(side / 58 + anchor * 0.32, -0.48, 0.48) : 0) - lean) *
      blend
    hang += ((free && grip ? 1 : 0) - hang) * blend
    pump += ((free && grip ? clamp(vy / 24, -1, 1) : 0) - pump) * blend
    const cling = p.wall && !board && !grip && !p.ground && !a
    const climb = sin(t * 13.5) * clamp(Math.abs(vy) / 10, 0, 1)
    pelvis.position.y =
      baseHeight +
      0.008 * breath +
      run * (0.043 * Math.abs(wave) - 0.05) -
      (board
        ? 0.132
        : menu
          ? k === 0
            ? 0.12
            : k === 2
              ? 0.108
              : 0.052
          : air
            ? 0.16
            : 0.025)
    pelvis.rotation.set(
      air && !board ? (grip ? -0.45 : 0.51) : 0,
      menu ? -0.34 : a === 3 ? phase * PI * 2 : 0,
      a === 8 ? phase * PI * 2 : 0,
    )
    spine_01.rotation.set(
      menu ? [0.18, 0.015, 0.224, 0.15, 0][k] : run * 0.22,
      menu ? 0.04 : 0,
      0,
    )
    spine_02.rotation.set(
      (p.hit ? -0.32 : 0.032) + breath * 0.012,
      menu
        ? 0.08
        : wave * run * 0.22 + (a === 1 || a === 4 ? 1 : -1) * hit * 0.48,
      menu ? -0.078 : 0,
    )
    spine_03.rotation.set(menu && k === 2 ? 0.12 : 0.012, menu ? 0.203 : 0, 0)
    neck_01.rotation.x = air ? -0.18 : menu ? -0.1 : 0
    head.rotation.set(
      (menu ? [0.17, 0.24, -0.05, 0.18, 0][k] : -run * 0.15) + breath * 0.025,
      menu ? 0.12 + 0.084 * sin(0.61 * t) : 0,
      menu ? 0.064 : 0,
    )
    if (air && !board && !a) {
      pelvis.rotation.x = 0.48 - 0.84 * hang + 0.94 * dive - 0.25 * pump
      pelvis.rotation.z = -lean
      spine_02.rotation.y += hang * 0.31 - 0.25 * lean
      neck_01.rotation.x = -0.22 - 0.33 * dive + 0.29 * hang
      head.rotation.y = -0.27 * hang
    }
    if (cling) {
      pelvis.rotation.set(0.12, climb * 0.19, 0)
      spine_01.rotation.x = 0.18
      spine_03.rotation.y = -climb * 0.36
      neck_01.rotation.x = -0.47
    }
    const down = bandit && p.hp === 0 && p.downBy >= 0
    if (down) {
      pelvis.position.y = baseHeight - 0.4
      spine_01.rotation.x = 0.23
      spine_02.rotation.x = 0.24
      head.rotation.x = 0.56
    }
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
      let ax = 0.18 + s * wave * run,
        az = s * 0.14,
        twist = s * 0.16,
        bend = -0.39 - 0.9 * run
      let lx = -0.2 - s * wave * run * 0.99,
        knee = 0.33 + run * Math.max(0, s * wave) * 1.24,
        stance = s * 0.115
      if (air) {
        ax = l ? 0.63 : -0.53
        az = s * 1.1
        bend = -0.29
        lx = l ? -1.32 : 0.36
        knee = l ? 1.42 : 1.01
        stance = s * 0.32
      }
      if (free) {
        // Reach with the lead arm, fold the opposing knee through the upswing,
        // then streamline both legs on the way down.
        lx += (0.22 - lx) * dive - (l ? 0.21 : 0.48) * pump
        knee += (0.22 - knee) * dive + (l ? 0.21 : 0.28) * pump
        stance += s * (0.08 * hang - 0.19 * dive)
        ax += dive * 0.81 + lean * s * 0.4
        az += s * (0.09 * sin(t * 4.1 + s) - 0.72 * dive)
        if (l) {
          ax += 0.39 * hang
          az -= 0.21 * pump
        }
      }
      if (cling) {
        ax = -1.75 - s * 0.75 * climb
        az = s * 0.48
        bend = -0.78 + s * 0.44 * climb
        lx = -0.83 + s * 0.62 * climb
        knee = 1.35 - s * 0.8 * climb
        stance = s * 0.42
      }
      if (k === 3 && !menu && !air) az = s * 0.35
      if (grip && !l) {
        ax = -2.77 + 0.24 * pump
        az = 0.235 - 0.29 * anchor
        bend = -0.16 - 0.11 * pump
      }
      if (board) {
        lx = -0.77
        knee = 1.1
        stance = s * 0.35
        // One arm balances the glider, the other keeps the bomb ready.
        const bank = clamp(
          ((p.vx || 0) * cos(p.yaw || 0) + (p.vz || 0) * sin(p.yaw || 0)) / 36,
          -1,
          1,
        )
        ax = (l ? 0.49 : -0.41) + 0.09 * breath + bank * 0.27
        az = s * ((l ? 1.13 : 0.87) + 0.073 * sin(t * 2.56 + s)) + bank * 0.23
        bend = l ? -0.36 : -0.83 + 0.08 * breath
        twist = s * (l ? 0.32 : 0.66)
      }
      if (menu) {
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
      }
      if (a === 1 || a === 2 || a === 6) {
        if (l === (a === 2)) {
          ax = -1.55 * hit
          az = s * 0.06
          bend = -0.14
        } else bend = -1.53
      }
      if (a === 4 && !l) {
        ax = -2.51 * hit
        bend = -0.48
      }
      if (a === 3 && l) {
        lx = -1.83 * hit
        knee = 0.09
      }
      if (a === 5) {
        ax = -2.5 + 2.3 * hit
        bend = -0.36
      }
      if (a === 7) {
        az = s * 1.95
        bend = -0.31
        ax = -0.2
      }
      if (down) {
        ax = -0.07
        az = s * 0.21
        bend = -0.55
        lx = l ? -1.49 : -0.17
        knee = l ? 1.5 : 1.86
        stance = s * 0.24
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
      foot.rotation.set(
        air && !board ? 0.38 : -(lx + knee) * 0.73,
        s * 0.13,
        -stance * 0.56,
      )
      fist.rotation.set(l && menu ? -0.13 : 0.026, -s * 0.09, -s * 0.04)
      fingers.forEach((f, i) => {
        const closed = a > 0 || (k === 0 && !grip) || (k === 3 && !l)
        f.rotation.set(
          0.1,
          -s * (closed ? 0.27 : 0.08),
          -s * (closed ? 0.91 : 0.16),
        )
      })
    }
    update?.(p, t, menu)
    if (flame) {
      flame.visible = !!p.flame
      flame.children.slice(1).forEach((f, i) => {
        f.scale.y = 1.45 + sin(t * 17 + i) * 0.63
        f.rotation.y = t * 3
      })
    }
  }
  function dispose() {
    skeleton.dispose()
    const geos = new Set(),
      mats = new Set()
    root.traverse((m) => {
      if (m.isMesh && m !== skin) {
        geos.add(m.geometry)
        mats.add(m.material)
      }
    })
    geos.forEach((g) => g.dispose())
    mats.forEach((m) => m.dispose())
  }
  return { root, pose, hand: bones.hand_l, dispose }
}
