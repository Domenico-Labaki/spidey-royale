import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  keyboard,
  moveKeys,
  inputCadence,
  commandStream,
} from '../src/controls.js'
import { heroes, buttons } from '../src/fighters.js'
import { Arena, integrate, interaction, waterline } from '../src/sim.js'
import { start, battery, land, floor } from '../src/island.js'
import { encode, decode, controls, readControls } from '../src/wire.js'

const roster = [
  { k: 0, name: 'One' },
  { k: 1, name: 'Two' },
]
const roam = () => new Arena(roster, 'roam').actors[0]
const frame = (p, mask, count = 1, yaw = 0) => {
  for (let i = 0; i < count; i++) integrate(p, { mask, yaw })
}

test('interacting never silently spends a pickup', () => {
  const g = new Arena(roster, 'royale', 30, false),
    p = g.actors[0]
  p.item = 1
  g.step([{ mask: 0, tap: buttons.Use, yaw: 0 }])
  assert.equal(p.item, 1)
  g.step([{ mask: 0, tap: buttons.R, yaw: 0 }])
  assert.equal(p.boost, 1)
  assert.equal(p.item, 0)
})
test('one anchor per press despite turning and holding', () => {
  const p = roam()
  frame(p, 16, 4)
  assert.ok(p.pending && !p.rope)
  frame(p, 16)
  assert.ok(p.rope)
  const { x, y, z } = p.rope
  for (let i = 0; i < 120; i++) {
    frame(p, 16, 1, i * 0.06)
    if (p.rope) assert.deepEqual([p.rope.x, p.rope.y, p.rope.z], [x, y, z])
    assert.equal(p.casts, 1)
  }
})
test('distant float coordinates and traversal poses round-trip alongside compact local actors', () => {
  const g = new Arena(roster),
    copy = new Arena(roster)
  const [a, b, c] = g.actors
  Object.assign(a, {
    x: 4218.623,
    y: 30,
    z: 6140.036,
    rope: { x: 4239.98, y: 58, z: 6122.56, len: 32, age: 0.5 },
  })
  Object.assign(b, { x: 3199, z: -3210, swimming: true, y: waterline })
  Object.assign(c, { wall: true, climbing: true, y: 13 })
  decode(encode(g, 0), copy, 0)
  const [p, q, r] = copy.actors
  for (const [value, expected] of [
    [p.x, a.x],
    [p.z, a.z],
    [p.rope.x, a.rope.x],
    [p.rope.z, a.rope.z],
  ])
    assert.ok(Math.abs(value - expected) < 0.001)
  assert.ok(
    q.swimming && Math.abs(q.y - waterline) < 1e-5 && r.climbing && r.wall,
  )
  assert.deepEqual(copy.ring, g.ring)
})

test('steady controls send at 10 Hz but frequent re-grapples and strikes send immediately', () => {
  const send = inputCadence()
  const held = { mask: buttons.Space, tap: 0 }
  const packets = Array.from({ length: 30 }, () => send(held))
  assert.equal(packets.filter(Boolean).length, 10)
  assert.equal(send({ mask: 0, tap: 0 }), true)
  assert.equal(send(held), true)
  assert.equal(send(held), false)
  assert.equal(send({ ...held, tap: buttons.Space }), true)
  assert.equal(send({ ...held, tap: buttons.M }), true)
  assert.equal(send({ ...held, tap: buttons.M }), true)
})

import { frameLimiter } from '../src/frame-rate.js'

test('render clock budgets 60 frames without rounding down at fractional refresh rates', () => {
  for (const hz of [30, 60, 90, 120, 144, 165, 240]) {
    const allow = frameLimiter()
    let frames = 0
    for (let i = 0; i < hz * 10; i++) frames += +allow((i * 1000) / hz)
    assert.equal(frames, Math.min(hz, 60) * 10)
    assert.equal(allow(12000), true)
    assert.equal(allow(12001), false)
  }
})

test('double tap detection survives frame batching, resets and long swing transfers', () => {
  const { Space, Brake, Shift } = buttons
  for (const gap of [75, 200, 285, 286, 600]) {
    const stream = commandStream()
    stream.change(Space, 0, Space, 0, 0, 0)
    stream.change(0, Space, 0, 0, 0, 50)
    stream.change(Space, 0, Space, 1, 0, gap)
    assert.equal(stream.sample(0, 0, 0).tap, Space)
    const second = stream.sample(0, 0, 0)
    assert.equal(second.tap, gap <= 285 ? Space | Brake : Space)
    assert.equal(second.mask, Space)
    assert.equal(second.yaw, 1)
    assert.equal(readControls(controls(second)).tap, second.tap)
    stream.reset()
    stream.change(Space, 0, Space, 1, 0, gap + 5)
    assert.ok(stream.sample().cancel)
    assert.equal(stream.sample().tap, Space)
  }
  assert.equal(readControls(controls({ tap: Brake })), null)
  assert.equal(readControls(controls({ mask: Brake })), null)
  for (const first of [Space, Shift]) {
    const stream = commandStream(),
      second = first === Shift ? Space : Shift
    stream.change(first, 0, first, 0, 0, 10)
    stream.change(0, first, 0, 0, 0, 76)
    stream.change(second, 0, second, 1, 0, 95)
    assert.equal(stream.sample().tap, first)
    const chord = stream.sample()
    assert.equal(chord.tap, Space | Shift)
    assert.equal(chord.release, first)
    assert.equal(chord.mask, second)
  }
})
