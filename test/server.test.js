import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { createHost } from '../server/host.js'
import { protocol, controls, encode, decode } from '../src/wire.js'
import { Arena } from '../src/sim.js'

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
  b.binary({ mask: 1, tap: 32, yaw: -1.5 })
  h.tick()
  assert.equal(g.actors[1].held, 1)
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

test('the server accepts climb and contextual use through the six-byte input frame', () => {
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

test('old clients are asked to reload before receiving the changed snapshot format', () => {
  const h = harness()
  for (const v of [1, undefined]) {
    const ws = h.player('quick', { protocol: v })
    assert.equal(ws.status, 4000)
    assert.match(ws.reason, /Refresh/)
  }
  assert.equal(h.rooms.size, 0)
})
