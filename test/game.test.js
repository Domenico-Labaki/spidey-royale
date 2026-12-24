import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arena, dist, integrate } from '../src/sim.js'
import { chains, move, heroes, buttons } from '../src/fighters.js'
import { encode, decode } from '../src/wire.js'
const players = [
  { name: 'One', k: 0 },
  { name: 'Two', k: 1 },
]
for (const fill of [true, false])
  test('two humans with bot fill ' + fill, () => {
    const game = new Arena(players, 'royale', 11, fill),
      replica = new Arena(players, 'royale', 11, fill)
    assert.equal(game.actors.filter((a) => !a.hench).length, fill ? 10 : 2)
    assert.equal(game.actors.filter((a) => a.hench).length, 15)
    const prev = new Map()
    for (let i = 0; i < 300; i++) {
      game.step([{ mask: 17, yaw: 0 }])
      if (i % 3 === 2) {
        decode(encode(game, 0, prev).slice().buffer, replica, 0)
        assert.ok(dist(game.actors[0], replica.actors[0]) < 0.09)
      }
    }
  })
test('all combos resolve and have distinct fighter titles', () => {
  for (const [seq] of chains)
    assert.equal(move(seq.slice(0, -1), seq.at(-1))[0], seq)
  for (const h of heroes) assert.equal(new Set(h.names).size, chains.length)
})
test('tether, build speed and release', () => {
  const p = new Arena(players).actors[0]
  for (let i = 0; i < 23; i++) integrate(p, { mask: 17, yaw: 0 })
  assert.ok(p.rope && p.z < 150)
  integrate(p, { mask: 1, yaw: 0 })
  assert.ok(!p.rope && p.vy > 0)
})
test('bandits can join a human without becoming win contenders', () => {
  const g = new Arena(players, 'royale', 4, false)
  g.step([{ mask: 512, yaw: 0 }])
  assert.equal(g.actors[2].owner, -1)
  g.hurt(g.actors[0], g.actors[2], 42)
  g.step([{ mask: 0, tap: 512, yaw: 0 }])
  assert.equal(g.actors[2].owner, 0)
  g.actors[1].hp = 0
  g.step()
  assert.ok(g.done)
  assert.equal(g.winner, 0)
})

import { floor, battery, torch } from '../src/island.js'
import { moveDescription } from '../src/fighters.js'
const duel = (k = 0) => {
  const g = new Arena(
    [
      { name: 'A', k },
      { name: 'B', k: 1 },
    ],
    'royale',
    421,
    false,
  )
  g.actors.length = 2
  const [a, b] = g.actors
  // Isolate the strike logic well above the skyline.
  Object.assign(a, { x: 30, y: 242, z: 35, ground: false })
  Object.assign(b, { x: 30, y: 242, z: 30, ground: false })
  return g
}
test('every player can recruit at spawn in a 10-player room', () => {
  const roster = Array.from({ length: 10 }, (_, i) => ({
    name: 'P' + i,
    k: i % 4,
  }))
  const g = new Arena(roster, 'royale', 99, false)
  for (let i = 0; i < 10; i++) g.hurt(g.actors[i], g.actors[i + 10], 42)
  g.step(roster.map((_, i) => ({ mask: 512, yaw: g.actors[i].yaw })))
  for (const p of g.actors.slice(0, 10))
    assert.ok(g.actors.some((a) => a.hench && a.owner === p.id))
})
for (let k = 0; k < 4; k++) {
  test(
    heroes[k].name +
      ' follows launchers into aerial strings and dive finishers',
    () => {
      const g = duel(k),
        [a, b] = g.actors
      for (const [i, tap] of [128, 64, 64, 128].entries()) {
        const before = b.hp
        g.step([{ mask: 0, tap, yaw: 0 }])
        assert.equal(a.combo, 'XZZX'.slice(0, i + 1))
        assert.ok(b.hp < before)
        if (i === 0) assert.ok(a.vy > 10 && b.vy > 10)
        if (i < 3) for (let frame = 0; frame < 7; frame++) g.step()
      }
      assert.ok(b.vy < -20)
      for (const [seq] of chains) assert.ok(moveDescription(k, seq))
    },
  )
  test(
    heroes[k].name +
      ' crosses blocks with explicit climbs, without tunneling or teleporting',
    () => {
      const g = new Arena([{ name: 'Traversal', k }], 'roam')
      const a = g.actors[0],
        start = a.z
      // At the lower travel speed this route takes longer. Reaching a
      // facade now requires a deliberate climb before continuing.
      for (let i = 0; i < 900; i++) {
        const old = a.y
        integrate(a, {
          mask: a.wall
            ? buttons.W | buttons.Climb
            : buttons.W | (k === 3 || i % 42 < 33 ? buttons.Space : 0),
          yaw: 0,
        })
        assert.ok(a.y >= floor(a.x, a.z))
        assert.ok(a.y - old < 2.5)
      }
      assert.ok(start - a.z > 400)
      if (k === 3) assert.ok(a.gliding && !a.rope)
      else assert.ok(a.casts >= 3)
    },
  )
}
test('perfect dodge counters incoming attacks in either player order', () => {
  for (const i of [0, 1]) {
    const g = duel(),
      defender = g.actors[i]
    const start = defender.hp
    g.step(g.actors.map((p) => ({ mask: p === defender ? 2048 : 64, yaw: 0 })))
    assert.equal(defender.hp, start)
    assert.ok(g.actors[1 - i].stun > 0)
    assert.ok(g.events.some((e) => e.type === 'counter' && e.a === i))
    assert.ok(defender.cd > 0)
  }
})
test('distinct signature effects, including cross-through and recovery', () => {
  for (let k = 0; k < 4; k++) {
    const g = duel(k),
      [a, b] = g.actors
    a.energy = 100
    a.hp -= 20
    const old = a.hp
    g.step([{ mask: 1024, yaw: 0 }])
    assert.ok(b.hp < heroes[1].hp)
    assert.ok(a.energy < 100)
    if (k === 0) assert.equal(a.energy, 12)
    if (k === 1) assert.ok(a.z < b.z && a.inv > 1)
    if (k === 2) assert.ok(a.hp > old && b.vz > 0)
    if (k === 3) assert.ok(g.events.some((e) => e.type === 'bomb'))
  }
})
test('the harbor round trip and optional equipment persist correctly', () => {
  const g = duel(),
    [a, b] = g.actors
  Object.assign(a, battery)
  for (let j = 0; j < 182; j++) g.step([{ mask: j === 0 ? 512 : 0, yaw: 0 }])
  assert.ok(dist(a, torch) < 5 && a.flame)
  for (let j = 0; j < 182; j++) g.step([{ mask: j === 0 ? 512 : 0, yaw: 0 }])
  assert.ok(dist(a, battery) < 3 && a.flame)
  Object.assign(a, { x: 0, y: 240, z: 0, ground: false })
  Object.assign(b, { x: 0, y: 240, z: -20, ground: false })
  g.step([{ mask: 256, yaw: 0 }])
  assert.ok(b.vz < 0 && b.hp === heroes[b.k].hp - 18)
})
test('full bot matches resolve deterministically, including a stable final state', () => {
  const run = () => {
    const g = new Arena([], 'royale', 37)
    while (!g.done && g.tick < 7200) g.step()
    assert.ok(g.done && g.winner >= 0)
    const tick = g.tick
    g.step()
    assert.equal(g.tick, tick)
    return [tick, g.winner, g.actors.map((a) => a.hp)]
  }
  assert.deepEqual(run(), run())
})

test('each advertised sequence lands every strike in an uninterrupted aerial duel', () => {
  const keys = { X: 128, C: 256, Z: 64 }
  for (let k = 0; k < heroes.length; k++)
    for (const [seq] of chains) {
      const game = duel(k)
      const [a, b] = game.actors
      for (const key of seq) {
        const prior = b.hp
        game.step([{ mask: 0, tap: keys[key], yaw: 0 }])
        assert.ok(b.hp < prior, heroes[k].name + ' ' + seq)
        for (let frame = 0; frame < 7; frame++) game.step()
      }
      assert.equal(a.combo, seq)
    }
})

test('a personal KO reserves the recruit, including across the network, without a crew cap', () => {
  const g = new Arena(players, 'royale', 12, false),
    other = new Arena(players, 'royale', 12, false),
    last = new Map()
  const [me, rival, first] = g.actors
  const use = { mask: 0, tap: 512, yaw: 0 }
  const near = { x: me.x, y: me.y, z: me.z }
  Object.assign(rival, near)
  g.hurt(me, first, 41)
  g.step([use, use])
  assert.equal(first.owner, -1)
  g.hurt(me, first, 1)
  g.step([null, use])
  decode(encode(g, 1, last), other, 1)
  assert.equal(other.actors[2].downBy, 0)
  assert.equal(first.owner, -1)
  for (const b of g.actors.slice(2)) {
    Object.assign(b, near)
    if (b.hp) g.hurt(me, b, 99)
    g.step([use])
    assert.equal(b.owner, 0)
    assert.equal(b.hp, 42)
    assert.equal(b.downBy, -1)
  }
  decode(encode(g, 1, last), other, 1)
  assert.equal(other.actors.filter((b) => b.owner === 0).length, 15)
  g.hurt(rival, me, 200)
  assert.ok(!g.actors.some((b) => b.owner === 0 || b.downBy === 0))
})
test('crew and ring KOs never earn a bandit and eliminated henchmen cannot fight', () => {
  const g = new Arena(players, 'royale', 22, false)
  const [me, , crew, enemy, neutral] = g.actors
  crew.owner = me.id
  g.hurt(crew, enemy, 99)
  g.hurt(neutral, neutral, 99)
  g.step([{ mask: 512, yaw: 0 }])
  for (const q of [enemy, neutral]) {
    assert.equal(q.hp, 0)
    assert.equal(q.downBy, -1)
    assert.equal(q.owner, -1)
  }
})
