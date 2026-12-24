import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keyboard, moveKeys, inputCadence } from '../src/controls.js'
import { heroes, chains, buttons } from '../src/fighters.js'
import { Arena, integrate, interaction, waterline } from '../src/sim.js'
import { start, battery, land, floor } from '../src/island.js'
import { encode, decode } from '../src/wire.js'

const roster = [
  { k: 0, name: 'One' },
  { k: 1, name: 'Two' },
]
const roam = () => new Arena(roster, 'roam').actors[0]
const frame = (p, mask, count = 1, yaw = 0) => {
  for (let i = 0; i < count; i++) integrate(p, { mask, yaw })
}

test('every move list chord resolves to its original hit for all four fighters', () => {
  for (let k = 0; k < heroes.length; k++)
    for (const [seq] of chains) {
      const keys = keyboard()
      const inputs = moveKeys(seq, 'keyboard', k)
      for (const [i, input] of inputs.entries()) {
        const parts = input.split(' + ')
        if (parts.length > 1) keys.down('ShiftLeft')
        const code = 'Key' + parts.at(-1)
        const action = buttons[seq[i]]
        assert.equal(keys.down(code), action)
        assert.equal(keys.down(code), 0)
        assert.equal(keys.mask(), action)
        assert.equal(keys.up('ShiftLeft'), 0)
        assert.equal(keys.mask(), action)
        keys.up(code)
        assert.equal(keys.mask(), 0)
      }
    }
  assert.deepEqual(moveKeys('XZZX'), ['K', 'J', 'J', 'K'])
  assert.deepEqual(moveKeys('CQ', 'pad'), ['LB', '↑'])
  assert.deepEqual(moveKeys('CZ', 'touch', 3), ['Bomb', 'Strike'])
})
test('tap Shift jumps while climb, dive, signature and dodge consume the modifier', () => {
  const keys = keyboard()
  keys.down('ShiftRight')
  assert.equal(keys.up('ShiftRight'), 32)
  keys.down('KeyW')
  keys.down('ShiftLeft')
  assert.equal(keys.mask(), 16385)
  keys.mask(true)
  keys.up('KeyW')
  assert.equal(keys.up('ShiftLeft'), 0)
  for (const [key, bit] of [
    ['KeyS', 4096],
    ['KeyK', 1024],
    ['KeyE', 2048],
  ]) {
    keys.down('ShiftRight')
    keys.down(key)
    assert.equal(keys.mask(), bit)
    keys.up(key)
    assert.equal(keys.up('ShiftRight'), 0)
  }
  keys.down('ShiftLeft')
  keys.reset()
  assert.equal(keys.up('ShiftLeft'), 0)
})
test('a held strike never repeats and each new tap advances the chain', () => {
  const g = new Arena(roster, 'royale', 4, false)
  g.actors.length = 2
  const [a, b] = g.actors
  Object.assign(a, { x: 0, y: 220, z: 0, ground: false })
  Object.assign(b, { x: 0, y: 220, z: -4, ground: false })
  for (let i = 0; i < 9; i++) g.step([{ mask: 64, yaw: 0 }])
  assert.equal(a.combo, 'Z')
  const hp = b.hp
  for (let i = 0; i < 8; i++) g.step([{ mask: 64, yaw: 0 }])
  assert.equal(b.hp, hp)
  g.step([{ mask: 64, tap: 64, yaw: 0 }])
  assert.equal(a.combo, 'ZZ')
  g.step([{ mask: 64, tap: 128, yaw: 0 }])
  for (let i = 0; i < 6; i++) g.step([{ mask: 64, yaw: 0 }])
  assert.equal(a.combo, 'ZZX')
  assert.ok(b.vy > 12)
})
test('a short stun buffers a hit and an ordinary dodge does not trigger a jump', () => {
  const g = new Arena(roster, 'royale', 9, false),
    a = g.actors[0]
  a.stun = 0.13
  g.step([{ mask: 0, tap: 64, yaw: 0 }])
  for (let i = 0; i < 5; i++) g.step()
  assert.equal(a.combo, 'Z')
  for (let i = 0; i < 8; i++) g.step()
  g.step([{ mask: 2048, yaw: 0 }])
  assert.equal(a.action, 8)
  assert.ok(a.ground && a.vy === 0)
})
test('context key prefers recruit or ride to spending a power and never spends twice', () => {
  const g = new Arena(roster, 'royale', 5, false),
    [a, , bandit] = g.actors
  const press = [{ mask: 32768, tap: 32768, yaw: 0 }]
  a.item = 1
  g.hurt(a, bandit, 100)
  assert.equal(interaction(a, g.actors), 'recruit')
  g.step(press)
  assert.equal(bandit.owner, 0)
  assert.equal(a.item, 1)
  assert.equal(interaction(a, g.actors), 'power')
  g.step(press)
  assert.equal(a.boost, 1)
  assert.equal(a.item, 0)
  assert.equal(g.events.filter((e) => e.type === 'boost').length, 1)
  Object.assign(a, battery, { item: 2 })
  g.step(press)
  assert.ok(a.trip && a.item === 2)
})
test('the rope pulls velocity toward the actual side of its anchor', () => {
  for (const sign of [-1, 1]) {
    const p = roam()
    Object.assign(p, {
      x: 0,
      y: 240,
      z: 0,
      ground: false,
      held: buttons.Space,
      rope: { x: sign * 26, y: 280, z: -44, len: 65, age: 0 },
    })
    frame(p, 16, 6)
    assert.ok(sign * p.vx > 2)
    const tangent = p.vy
    frame(p, 0)
    assert.ok(!p.rope && p.vy < tangent && sign * p.vx > 0)
  }
})
test('a held swing stays on one point and a released cut cannot cast again by itself', () => {
  const p = roam()
  frame(p, 16)
  const point = ({ x, y, z }) => [x, y, z]
  const first = point(p.rope)
  for (let i = 0; i < 136; i++) {
    frame(p, 16, 1, i / 18)
    if (p.rope) assert.deepEqual(point(p.rope), first)
    assert.equal(p.casts, 1)
  }
})
test('running into a wall stays grounded, holding climb ascends, releasing drops, continuing mantles', () => {
  const p = roam()
  Object.assign(p, { z: start.b + 3, y: floor(start.x, start.b + 3) })
  frame(p, 1, 20)
  assert.ok(p.wall && p.ground && !p.climbing)
  frame(p, 16385, 25)
  assert.ok(
    p.wall && p.climbing && p.y > 10 && p.y < start.h && Math.abs(p.yaw) < 0.01,
  )
  const drop = { ...p }
  frame(drop, 1, 10)
  assert.ok(!drop.climbing && drop.y < p.y)
  frame(p, 16385, 110)
  assert.ok(!p.climbing && p.y >= start.h)
})
test('surface travel preserves the chosen heading, allows leaping and walks out onto shore', () => {
  const p = roam()
  Object.assign(p, { x: battery.x, z: battery.z + 35, y: 2, ground: false })
  assert.ok(!land(p.x, p.z))
  frame(p, 0, 25)
  assert.ok(p.swimming && !p.ground)
  assert.equal(p.y, waterline)
  const leap = { ...p }
  frame(leap, 32)
  assert.ok(leap.vy > 0 && !leap.swimming)
  frame(p, 1, 30)
  assert.ok(p.swimming && p.vz < -8)
  frame(p, 1, 45)
  assert.ok(!p.swimming && p.ground && land(p.x, p.z))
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
  assert.ok(q.swimming && q.y === waterline && r.climbing && r.wall)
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
  assert.equal(send({ ...held, tap: buttons.Z }), true)
  assert.equal(send({ ...held, tap: buttons.Z }), true)
})
