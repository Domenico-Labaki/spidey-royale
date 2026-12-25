import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chooseAnchor,
  brakeAnchors,
  zipAnchor,
  clear,
  floor,
  mountRegion,
  start,
} from '../src/island.js'
import { initialMotion, integrate, lineGuide } from '../src/motion.js'
import { buttons as key } from '../src/fighters.js'

const point = ({ x, y, z }) => ({ x, y, z })
const diver = (k, x, y, z) => ({
  ...initialMotion(),
  hp: 200,
  x,
  y,
  z,
  k,
  yaw: 0,
  ground: false,
  vy: -55,
  held: key.Ctrl,
})
const cast = { mask: key.Ctrl | key.Space, yaw: 0 }
const tower = (x, z, h, a = 4, b = 4) => ({
  x,
  z,
  h,
  l: x - a,
  t: z - b,
  r: x + a,
  b: z + b,
  p: [x - a, z - b, x + a, z - b, x + a, z + b, x - a, z + b],
})

test('20 Midtown dive catches agree with the pre-cast surface and survive a held dive', () => {
  for (let i = 0; i < 20; i++) {
    const p = diver(
      i % 3,
      start.x + (i % 5) * 0.12,
      175 - i * 0.07,
      90 + i * 0.1,
    )
    p.vz = -19
    const target = chooseAnchor({ ...p, vy: 0 }, 0)
    assert.ok(target && target.y > p.y && target.z < p.z && clear(p, target))
    assert.ok(floor(target.x, target.z, 0.1) >= target.y)
    for (let frame = 0; frame < 8; frame++) {
      integrate(p, cast)
      assert.deepEqual(point(frame < 4 ? p.pending : p.rope), target)
      assert.equal(p.casts, frame < 4 ? 0 : 1)
      assert.ok(!p.diving)
    }
    assert.ok(p.vy > -15)
  }
})

test('a low side catch is available at the apex and stays unreachable in 20 blocked dives', () => {
  const base = diver(0, 4650, 40, 4100)
  const release = mountRegion({ buildings: [tower(4670, 4106, 42)] })
  try {
    const target = chooseAnchor(base, 0)
    assert.ok(target && target.y === 42 && clear(base, target))
    assert.deepEqual(chooseAnchor({ ...base, vy: 0 }, 0), target)
    assert.equal(chooseAnchor({ ...base, y: 100 }, 0), null)
    const remove = mountRegion({ buildings: [tower(4660, 4103, 240)] })
    try {
      for (let i = 0; i < 20; i++) {
        const p = { ...base, k: i % 3, y: 40 - i * 0.035, z: 4100 + i * 0.013 }
        assert.equal(clear(p, target), false)
        integrate(p, cast)
        assert.equal(p.rope, null)
        assert.equal(p.casts, 0)
        assert.ok(p.miss > 0)
      }
    } finally {
      remove()
    }
    assert.deepEqual(chooseAnchor(base, 0), target)
  } finally {
    release()
  }
})

test('thin obstacles block a segment and symmetric targets do not depend on region load order', () => {
  const p = diver(0, 4600, 30, 4200)
  const blocks = [tower(4580, 4160, 60), tower(4620, 4160, 60)]
  const read = (rows) => {
    const remove = rows.map((b) => mountRegion({ buildings: [b] }))
    try {
      return chooseAnchor(p, 0)
    } finally {
      for (const drop of remove) drop()
    }
  }
  const hook = read(blocks)
  assert.ok(hook)
  assert.deepEqual(read([...blocks].reverse()), hook)
  const remove = mountRegion({
    buildings: [tower(4600, 4185.666, 70, 30, 0.015)],
  })
  try {
    assert.equal(clear(p, hook), false)
  } finally {
    remove()
  }
  assert.equal(clear(p, hook), true)
})

test('a missed cast never fires on a later frame and a fresh hold connects after lifting', () => {
  const p = diver(0, 4650, 40, 4100)
  integrate(p, cast)
  assert.equal(p.rope, null)
  const remove = mountRegion({ buildings: [tower(4650, 4060, 65)] })
  try {
    integrate(p, cast)
    assert.equal(p.rope, null)
    integrate(p, { mask: 0, yaw: 0 })
    integrate(p, cast)
    for (let t = 0; t < 4; t++) integrate(p, cast)
    assert.ok(p.rope)
    assert.equal(p.casts, 1)
  } finally {
    remove()
  }
})
test('a delayed dive recatch survives a touchdown at the foot of a tower', () => {
  const remove = mountRegion({
    buildings: [tower(4650, 4060, 65), tower(4650, 4100, 8)],
  })
  try {
    for (const k of [0, 1, 2, 3]) {
      const p = diver(k, 4650, 8.06, 4100)
      for (let t = 0; t < 5; t++) integrate(p, cast)
      assert.ok(p.rope || p.gliding)
      assert.ok(!p.diving && p.y > 8)
    }
  } finally {
    remove()
  }
})

test('the zip aims at the first visible façade and the original hook returns when an obstruction clears', () => {
  const p = diver(0, 4600, 50, 4200)
  const target = { x: p.x, y: 80, z: p.z - 50 }
  const near = tower(4600, 4184, 64, 5, 0.015)
  const far = tower(4600, 4175, 71)
  for (const buildings of [
    [far, near],
    [near, far],
  ]) {
    const remove = mountRegion({ buildings })
    try {
      const face = zipAnchor(p, 0)
      assert.ok(face && Math.abs(face.z - near.b) < 1e-5)
      assert.ok(clear(p, face) && !clear(p, target))
      const guide = lineGuide(p, target)
      assert.ok(Math.abs(guide.z - near.b) < 1e-5 && clear(p, guide))
      assert.equal(guide.y, near.h)
    } finally {
      remove()
    }
    assert.equal(lineGuide(p, target), target)
    assert.equal(zipAnchor(p, 0), null)
  }
})
test('two exposed supports span opposite sides and a lone tower cannot create a second brake strand', () => {
  const p = diver(0, 4600, 50, 4200)
  const left = tower(4580, 4200, 80),
    right = tower(4620, 4200, 80)
  const remove = mountRegion({ buildings: [left] })
  try {
    assert.equal(brakeAnchors(p, 0), null)
    integrate(p, { mask: key.Space, tap: key.Space | key.Brake, yaw: 0 })
    assert.ok(!p.brace && !p.rope && p.miss)
    const drop = mountRegion({ buildings: [right] })
    try {
      const [a, b] = brakeAnchors(p, 0)
      assert.ok(a.x > p.x && b.x < p.x && clear(p, a) && clear(p, b))
      assert.ok(floor(a.x, a.z, 0.1) >= a.y && floor(b.x, b.z, 0.1) >= b.y)
    } finally {
      drop()
    }
  } finally {
    remove()
  }
})
