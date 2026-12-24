import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { createHost } from '../server/host.js'
import {
  protocol,
  controls,
  encode,
  decode,
  movementHistory,
} from '../src/wire.js'
import { Arena, integrate } from '../src/sim.js'

// Exercise the real host message handlers without opening ports, waiting for
// the ring timer or writing leaderboard results to an external database.
function harness() {
  let now = 1_000_000
  const saves = []
  const host = createHost({
    clock: () => now,
    save: async (...args) => saves.push(args),
  })
  function player(type, opts = {}) {
    const ws = new EventEmitter()
    const messages = []
    ws.readyState = 1
    ws.send = (data) =>
      messages.push(typeof data === 'string' ? JSON.parse(data) : data)
    ws.close = (status, reason) => {
      ws.status = status
      ws.reason = reason
      ws.readyState = 3
      ws.emit('close')
    }
    ws.terminate = () => ws.close(1006)
    host.wss.emit('connection', ws)
    ws.snapshot = () => messages.findLast((m) => m instanceof Uint8Array)
    ws.last = (type) => messages.findLast((m) => m.type === type)
    ws.input = (obj) =>
      ws.emit('message', Buffer.from(JSON.stringify(obj)), false)
    ws.binary = (obj) => ws.emit('message', Buffer.from(controls(obj)), true)
    ws.input({ type, protocol, guest: randomUUID(), name: 'Guest', ...opts })
    return ws
  }
  return {
    ...host,
    player,
    saves,
    advance: (ms) => {
      now += ms
      host.tick()
    },
  }
}

test('a private room requires two players and accepts only host configuration', () => {
  const h = harness(),
    guest = randomUUID()
  const a = h.player('create', { guest, k: 3 }),
    { code } = a.last('lobby')
  a.input({ type: 'launch' })
  assert.equal(a.last('start'), undefined)
  const dup = h.player('join', { code, guest: guest.toUpperCase() })
  assert.equal(dup.status, 4000)
  const b = h.player('join', { code })
  b.input({ type: 'fill', fill: false })
  b.input({ type: 'launch' })
  assert.equal(a.last('lobby').fill, true)
  assert.equal(b.last('start'), undefined)
  h.advance(55_000)
  a.input({ type: 'fill', fill: false })
  a.input({ type: 'launch' })
  h.advance(100)
  assert.equal(a.readyState, 1)
  assert.equal(b.last('start').users[0].k, 3)
  assert.equal(b.last('start').fill, false)
  const g = h.rooms.get(code).game
  assert.equal(g.actors.filter((a) => !a.hench).length, 2)
  assert.equal(g.actors.filter((a) => a.hench).length, 15)
  b.binary({ mask: 1, tap: 32, yaw: -1.5, seq: 40888 })
  h.tick()
  assert.equal(g.actors[1].held, 1)
  h.tick()
  h.tick()
  const replica = new Arena(b.last('start').users)
  assert.equal(decode(b.snapshot(), replica, 1), 40888)
  assert.equal(replica.actors[1].held, 1)
  h.advance(800)
  assert.equal(g.actors[1].held, 0)
  b.close()
  h.tick()
  assert.equal(a.last('end').winner, 0)
  assert.equal(h.saves.length, 0)
  assert.equal(h.rooms.size, 0)
})

test('quick matchmaking separates fill modes, aborts countdown on departure and starts automatically', () => {
  const h = harness()
  const a = h.player('quick'),
    b = h.player('quick', { fill: false })
  assert.equal(h.rooms.size, 2)
  const c = h.player('quick')
  a.input({ type: 'launch' })
  assert.equal(a.last('start'), undefined)
  assert.equal(a.last('lobby').startIn, 12)
  c.close()
  h.advance(13000)
  assert.equal(a.last('start'), undefined)
  const d = h.player('quick')
  h.advance(12001)
  assert.equal(d.last('start').id, 1)
  assert.equal(d.last('start').fill, true)
  assert.equal(b.last('start'), undefined)
  a.close()
  b.close()
  d.close()
})

test('private lobbies promote a new host, auto-launch at ten and reject late joins', () => {
  const h = harness(),
    a = h.player('create'),
    { code } = a.last('lobby')
  const b = h.player('join', { code })
  a.close()
  assert.equal(b.last('lobby').host, true)
  const rest = Array.from({ length: 9 }, () => h.player('join', { code }))
  assert.equal(b.last('start').users.length, 10)
  assert.equal(rest.at(-1).last('start').id, 9)
  assert.equal(h.player('join', { code }).status, 4000)
  b.close()
  for (const ws of rest) ws.close()
})

test('a fast combat result scores the original roster once, including eliminated players who left', () => {
  const h = harness(),
    a = h.player('create', { fill: false }),
    { code } = a.last('lobby')
  const b = h.player('join', { code }),
    c = h.player('join', { code })
  a.input({ type: 'launch' })
  const game = h.rooms.get(code).game
  const [p, q, r] = game.actors
  game.hurt(p, q, 999)
  h.tick()
  b.close()
  game.hurt(p, r, 999)
  h.tick()
  h.tick()
  assert.equal(c.last('end').winner, 0)
  assert.equal(h.saves.length, 1)
  const [rows, winner] = h.saves[0]
  assert.equal(winner, 0)
  assert.equal(rows.length, 3)
  assert.equal(rows[0].kills, 2)
})

test('stationary remote actors clear action flags without waiting for a full keyframe', () => {
  const users = [
    { name: 'One', k: 0 },
    { name: 'Two', k: 3 },
  ]
  const a = new Arena(users),
    b = new Arena(users),
    cache = new Map()
  a.actors[1].action = 7
  a.actors[1].anim = 0.62
  a.actors[1].gliding = true
  a.tick = 15
  decode(encode(a, 0, cache), b, 0)
  assert.equal(b.actors[1].anim, 0.62)
  a.actors[1].action = 0
  a.actors[1].gliding = false
  a.tick = 30
  decode(encode(a, 0, cache), b, 0)
  assert.equal(b.actors[1].action, 0)
  assert.equal(b.actors[1].gliding, false)
})

test('the server accepts climb and contextual use through the eight-byte input frame', () => {
  const h = harness()
  const a = h.player('create', { fill: false })
  const code = a.last('lobby').code
  const b = h.player('join', { code })
  a.input({ type: 'launch' })
  const game = h.rooms.get(code).game
  const [me] = game.actors
  me.item = 1
  a.binary({ mask: 16385, tap: 32768, yaw: 0 })
  h.tick()
  assert.equal(me.held, 16385)
  assert.equal(me.item, 0)
  assert.equal(me.boost, 1)
  assert.equal(game.events.filter((e) => e.type === 'boost').length, 1)
  h.tick()
  assert.equal(game.events.filter((e) => e.type === 'boost').length, 0)
  a.close()
  b.close()
})

test('old clients must reload before using the new simulation', () => {
  const h = harness()
  for (const v of [1, 2, 3, undefined]) {
    const ws = h.player('quick', { protocol: v })
    assert.equal(ws.status, 4000)
    assert.match(ws.reason, /Refresh/)
  }
  assert.equal(h.rooms.size, 0)
})

test('delayed snapshots replay only unacknowledged movement and leave an attached anchor alone', () => {
  const users = [{ name: 'Tester', k: 0 }]
  const server = new Arena(users, 'roam'),
    client = new Arena(users, 'roam')
  const history = movementHistory()
  const event = { mask: 16, tap: 16, yaw: 0 }
  const first = history.record(event)
  event.tap = 0
  const next = history.record(event)
  const a = client.actors[0],
    p = server.actors[0]
  history.reconcile(a, decode(encode(server, 0), client, 0))
  integrate(p, first)
  integrate(p, next)
  assert.ok(a.rope && p.rope)
  assert.ok(Math.abs(a.y - p.y) < 0.1)
  const snap = encode(server, 0, new Map(), next.seq)
  history.reconcile(a, decode(snap, client, 0))
  assert.equal(a.held, 16)
  assert.equal(a.rope.age, p.rope.age)
  history.record({ mask: 0, tap: 0, yaw: 0 })
  history.reconcile(a, decode(snap, client, 0))
  assert.equal(a.rope, null)
  assert.equal(a.held, 0)
})

test('the same action can restart with a different move on a second client', () => {
  const users = [
    { name: 'One', k: 0 },
    { name: 'Two', k: 1 },
  ]
  const server = new Arena(users),
    client = new Arena(users),
    cache = new Map()
  const [a, b] = server.actors
  Object.assign(a, { combo: 'XZZ', window: 0.85, action: 0, held: 32768 })
  Object.assign(b, {
    x: a.x + 3,
    z: a.z,
    y: a.y,
    action: 1,
    anim: 0.11,
    combo: 'Z',
  })
  decode(encode(server, 0, cache), client, 0)
  assert.equal(client.actors[0].combo, 'XZZ')
  assert.equal(client.actors[0].window, 0.85)
  assert.equal(client.actors[0].held, 32768)
  assert.equal(client.actors[1].anim, 0.11)
  assert.equal(client.actors[1].combo, 'Z')
  server.tick = 3
  Object.assign(b, { anim: 0.31, combo: 'XZ' })
  decode(encode(server, 0, cache), client, 0)
  assert.equal(client.actors[1].combo, 'XZ')
  assert.equal(client.actors[1].anim, 0.31)
})

test('local snapshot precision keeps a street-level fighter outside a nearby high-rise', () => {
  const users = [{ name: 'Walker', k: 0 }]
  const game = new Arena(users, 'roam'),
    client = new Arena(users, 'roam')
  Object.assign(game.actors[0], { x: -59.583, z: 64.338, y: 0, ground: true })
  decode(encode(game, 0), client, 0)
  const me = client.actors[0]
  assert.ok(Math.abs(me.z - game.actors[0].z) < 0.0001)
  integrate(me, { mask: 17, yaw: 0 })
  assert.ok(me.y < 1)
})

function privatePair() {
  const h = harness(),
    a = h.player('create', { fill: false, k: 0 })
  const code = a.last('lobby').code
  h.player('join', { code })
  a.input({ type: 'launch' })
  const g = h.rooms.get(code).game
  return { h, a, g, me: g.actors[0] }
}
test('a packet stall stops steering without creating a fresh Space press', () => {
  const { h, a, me } = privatePair()
  a.binary({ mask: 17, tap: 17, yaw: 0 })
  h.tick()
  const rope = me.rope
  assert.ok(rope)
  h.advance(850)
  assert.equal(me.held, 16)
  assert.equal(me.rope, rope)
  a.binary({ mask: 17, tap: 0, yaw: 1 })
  h.tick()
  assert.equal(me.rope, rope)
  assert.equal(me.casts, 1)
  me.rope = null
  h.advance(980)
  a.binary({ mask: 17, tap: 0, yaw: 0 })
  h.tick()
  assert.equal(me.rope, null)
  a.binary({ mask: 17, tap: 16, yaw: 0 })
  h.tick()
  assert.equal(me.casts, 2)
})
test('a delayed batch preserves separate attack taps without repeating a stale held key', () => {
  const { h, a, me } = privatePair()
  const press = { mask: 64, tap: 64, yaw: 0 }
  for (let n = 0; n < 3; n++) a.binary(press)
  for (let i = 0; i < 19; i++) h.tick()
  assert.equal(me.combo, 'ZZZ')
  const damage = me.damage
  h.advance(990)
  for (let i = 0; i < 10; i++) {
    a.binary({ ...press, tap: 0 })
    h.tick()
  }
  assert.equal(me.damage, damage)
  assert.equal(me.combo, 'ZZZ')
})
