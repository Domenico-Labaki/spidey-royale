import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { createHost } from '../server/host.js'
import {
  protocol,
  inputSize,
  readControls,
  controls,
  encode,
  decode,
  movementHistory,
} from '../src/wire.js'
import { Arena, integrate } from '../src/sim.js'
import { InputQueue } from '../server/inputs.js'
import { routes } from '../src/fighters.js'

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
    let seq = 0
    ws.binary = (obj) =>
      ws.emit('message', Buffer.from(controls({ seq: ++seq, ...obj })), true)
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

test('the server accepts climb and power through a single v5 input frame', () => {
  const h = harness()
  const a = h.player('create', { fill: false })
  const code = a.last('lobby').code
  const b = h.player('join', { code })
  a.input({ type: 'launch' })
  const game = h.rooms.get(code).game
  const [me] = game.actors
  me.item = 1
  a.binary({ mask: 16385, tap: 8192, yaw: 0 })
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
  for (const v of [1, 2, 3, 4, undefined]) {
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
  assert.equal(a.rope.y, p.rope.y)
  assert.equal(a.held, 0)
  history.record({ mask: 0, tap: 32, release: 32, yaw: 0 })
  history.reconcile(a, decode(snap, client, 0))
  assert.equal(a.rope, null)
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
  Object.assign(a, { combo: 'MMM', window: 0.85, action: 0, held: 32768 })
  Object.assign(b, {
    x: a.x + 3,
    z: a.z,
    y: a.y,
    action: 1,
    anim: 0.11,
    combo: 'M',
  })
  decode(encode(server, 0, cache), client, 0)
  assert.equal(client.actors[0].combo, 'MMM')
  assert.equal(client.actors[0].window, 0.85)
  assert.equal(client.actors[0].held, 32768)
  assert.equal(client.actors[1].anim, 0.11)
  assert.equal(client.actors[1].combo, 'M')
  server.tick = 3
  Object.assign(b, { anim: 0.31, combo: 'NM' })
  decode(encode(server, 0, cache), client, 0)
  assert.equal(client.actors[1].combo, 'NM')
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
test('a packet stall stops steering and cancels charges without detaching or inventing a cast', () => {
  const { h, a, me } = privatePair()
  a.binary({ mask: 17, tap: 17, yaw: 0 })
  h.tick()
  const anchor = me.rope
  assert.ok(anchor)
  a.binary({ mask: 49, tap: 32, yaw: 0 })
  h.tick()
  assert(me.charge > 0)
  h.advance(850)
  assert.equal(me.held, 0)
  assert.equal(me.charge, 0)
  assert.equal(me.rope, anchor)
  a.binary({ mask: 17, tap: 0, yaw: 1 })
  h.tick()
  assert.equal(me.rope, anchor)
  me.rope = null
  h.advance(980)
  a.binary({ mask: 16, tap: 0, yaw: 0 })
  h.tick()
  assert.equal(me.rope, null)
  a.binary({ mask: 0, release: 16, yaw: 0 })
  h.tick()
  a.binary({ mask: 16, tap: 16, yaw: 0 })
  h.tick()
  assert.equal(me.casts, 2)
})

test('a delayed burst preserves order, press-time aim, one follow-up, and consumed-only acknowledgements', () => {
  const { h, a, g, me } = privatePair()
  const q = g.actors[1]
  g.actors.length = 2
  Object.assign(q, { x: me.x, z: me.z - 1, y: me.y })
  a.binary({ mask: 64, tap: 64, seq: 1, yaw: 0 })
  a.binary({ mask: 0, release: 64, seq: 2, yaw: 1 })
  a.binary({ mask: 64, tap: 64, seq: 3, yaw: 0 })
  a.binary({ mask: 64, tap: 0, seq: 4, yaw: 2.5 })
  const intent = [...h.rooms.values()][0].clients[0].intent
  assert.equal(intent.ack, 0)
  for (let n = 1; n <= 4; n++) {
    h.tick()
    assert.equal(intent.ack, n)
    if (n === 3) assert.equal(me.queued.yaw, 0)
  }
  for (let n = 0; n < 18; n++) h.tick()
  assert.equal(me.combo, 'MM')
  assert.equal(me.serial, 2)
  assert.equal(q.hp, 187)
  const damage = me.damage
  h.advance(990)
  for (let n = 0; n < 8; n++) {
    a.binary({ mask: 64, tap: 0, yaw: 0, seq: 5 + n })
    h.tick()
  }
  assert.equal(me.damage, damage)
  assert.equal(me.serial, 2)
})

test('control validation rejects malformed inputs and v4 frames', () => {
  const packet = controls({
    mask: 1,
    tap: 16,
    release: 16,
    seq: 7,
    yaw: Math.PI * 2 + 1.15,
    pitch: -0.33,
    parent: 55,
    tick: 999,
  })
  assert.equal(packet.length, inputSize)
  assert.deepEqual(readControls(packet), {
    mask: 1,
    tap: 16,
    release: 16,
    seq: 7,
    yaw: 1.15,
    pitch: -0.33,
    parent: 55,
    tick: 999,
    cancel: false,
  })
  assert.equal(readControls(new Uint8Array(8)), null)
  assert.equal(readControls(controls({ mask: 1024 })), null)
  packet[packet.length - 1] = 4
  assert.equal(readControls(packet), null)
})

test('sequence wrap, duplicate rejection, stale follow-ups, and cancel discard obsolete frames', () => {
  const queue = new InputQueue()
  const send = (seq, extras = {}) =>
    queue.receive(
      controls({ seq, mask: 16, tap: 16, tick: 99, ...extras }),
      100,
    )
  assert(send(65535))
  assert(!send(65535))
  assert(send(0, { mask: 0, tap: 0, release: 16 }))
  assert(!send(65534))
  assert(send(1, { yaw: 1, pitch: 0.3 }))
  assert.equal(queue.next(100).tap, 16)
  assert.equal(queue.next(101).release, 16)
  const last = queue.next(102)
  assert.deepEqual([last.tap, last.yaw, last.pitch], [16, 1, 0.3])
  assert.equal(queue.next(103).tap, 0)
  assert(send(2, { tick: 77, mask: 0, tap: 128 }))
  assert(queue.next(101).cancel)
  assert(send(3, { tap: 32 }))
  assert(send(4, { cancel: true }))
  assert.equal(queue.next(101).tap, 0)
  assert.equal(queue.ack, 4)
})

test('every fighter route, paired state, deadlines and remote move restart survive protocol round trips', () => {
  for (let k = 0; k < 4; k++) {
    const users = [
      { name: 'P', k },
      { name: 'Q', k },
    ]
    const g = new Arena(users, 'royale', 37, false),
      replica = new Arena(users, 'royale', 37, false)
    const [p, q] = g.actors,
      [a, b] = replica.actors
    const cache = new Map()
    g.tick = 65000
    if (k === 3) p.lift = 137
    for (const route of routes(k)) {
      g.tick += 3
      Object.assign(p, {
        x: 5999.831,
        y: 89.589,
        z: 7100.32,
        grip: 1,
        focus: 1,
        gripUntil: g.tick + 10,
        hp: 174.25,
        action: route.action,
        anim: 0.5,
        combo: route.code,
        serial: route.id,
        confirmed: true,
        counterUntil: g.tick + 8,
        held: 65535,
        stun: 1 / 30,
        lock: 2 / 30,
        inv: 3 / 30,
      })
      Object.assign(q, {
        x: p.x + 1,
        z: p.z,
        y: p.y,
        grippedBy: 0,
        action: route.action,
        combo: route.code,
        serial: route.id,
      })
      assert.equal(decode(encode(g, 0, cache, route.id), replica, 0), route.id)
      assert.equal(replica.tick, g.tick)
      assert.equal(a.focus, 1)
      if (k === 3) assert.equal(a.lift, 137)
      assert.equal(a.grip, 1)
      assert.equal(a.gripUntil, p.gripUntil)
      assert.equal(b.grippedBy, 0)
      assert.equal(a.counterUntil, p.counterUntil)
      assert.equal(a.confirmed, true)
      assert.equal(a.hp, p.hp)
      assert.equal(a.action, route.action)
      assert.equal(a.combo, route.code)
      assert.equal(b.combo, route.code)
      assert.equal(b.serial, route.id)
      assert.equal(a.held, 65535)
    }
  }
})

test('world extrema, secondary line, pending cast, ledge and dive flags restore and clear after a keyframe', () => {
  const users = Array.from({ length: 10 }, (_, k) => ({
    name: String(k),
    k: k % 4,
  }))
  const original = new Arena(users),
    copy = new Arena(users),
    cache = new Map()
  const edge = { x: 5678.5, y: 302.75, z: 7700.5 }
  original.tick = 70200
  for (const p of original.actors)
    Object.assign(p, {
      ...edge,
      rope: { ...edge, len: 106.25, age: 9 },
      secondary: edge,
      ledge: edge,
      diving: true,
      wallRun: true,
      travelTicks: 4,
      travelYaw: -0.45,
      pending: edge,
      preventGrab: true,
      charge: 0.8,
      braking: true,
      bank: -1,
      casts: 300,
    })
  decode(encode(original, 0, cache), copy, 0)
  const me = copy.actors[0]
  assert.equal(copy.tick, 70200)
  assert.equal(me.casts, 300)
  assert.equal(me.preventGrab, true)
  assert.equal(me.travelTicks, 4)
  assert.equal(me.travelYaw, -0.45)
  assert.deepEqual(me.pending, edge)
  for (const actor of copy.actors) {
    assert.equal(actor.rope.len, 106.25)
    assert.deepEqual(actor.secondary, edge)
    assert.deepEqual(actor.ledge, edge)
    assert.equal(actor.diving, true)
    assert.equal(actor.bank, -1)
  }
  original.tick += 3
  for (const p of original.actors)
    Object.assign(p, {
      rope: null,
      secondary: null,
      ledge: null,
      pending: null,
      travelTicks: 0,
      bank: 0,
      diving: false,
      braking: false,
    })
  decode(encode(original, 0, cache), copy, 0)
  assert.equal(me.pending, null)
  assert.equal(copy.actors.at(-1).rope, null)
})

test('simultaneous eliminations are draws for all surviving sockets, with no win and one result', () => {
  for (const reverse of [false, true]) {
    const h = harness(),
      a = h.player('create', { fill: false }),
      code = a.last('lobby').code
    const b = h.player('join', { code })
    a.input({ type: 'launch' })
    const game = h.rooms.get(code).game
    game.actors.length = 2
    game.tick = 8400 - 1
    game.actors[0].hp = game.actors[1].hp = 1
    if (reverse) [game.actors[0].name, game.actors[1].name] = ['B', 'A']
    h.tick()
    h.tick()
    for (const peer of [a, b]) {
      assert.equal(peer.last('end').draw, true)
      assert.equal(peer.last('end').winner, -1)
      assert.equal(peer.last('end').forfeit, false)
    }
    assert.equal(h.saves.length, 1)
    assert.equal(h.saves[0][1], -1)
  }
})
test('private practice uses real match rules but never writes scores', () => {
  const h = harness(),
    a = h.player('create', { fill: false, practice: true }),
    code = a.last('lobby').code
  const b = h.player('join', { code })
  a.input({ type: 'launch' })
  const game = h.rooms.get(code).game
  game.hurt(game.actors[0], game.actors[1], 999)
  h.tick()
  assert.equal(b.last('end').winner, 0)
  assert.equal(b.last('end').practice, true)
  assert.equal(h.saves.length, 0)
})

test('queued brake and charge releases preserve the sampled hold duration even on a coalesced delivery', () => {
  for (const bit of [16, 32]) {
    const intent = new InputQueue()
    assert(intent.receive(controls({ seq: 1, tap: bit, mask: bit }), 12))
    assert(intent.receive(controls({ seq: 4, mask: bit }), 12))
    assert(intent.receive(controls({ seq: 7, release: bit, mask: 0 }), 12))
    assert.equal(intent.next(12).tap, bit)
    for (let i = 13; i < 18; i++) assert.equal(intent.next(i).mask, bit)
    assert.equal(intent.next(18).release, bit)
    assert.equal(intent.next(19).release, 0)
  }
})

test('the client receives grip confirmation at contact, before the next 10 Hz snapshot', () => {
  const { h, a, g, me } = privatePair()
  const q = g.actors[1]
  g.actors.length = 2
  Object.assign(q, { x: me.x, z: me.z - 1, y: me.y })
  a.binary({ mask: 2, tap: 128, release: 128, seq: 1 })
  for (let i = 0; i < 9; i++) h.tick()
  const replica = new Arena(
    a.last('start').users,
    'royale',
    a.last('start').seed,
    false,
  )
  decode(a.snapshot(), replica, 0)
  assert.equal(replica.tick, 9)
  assert.equal(replica.actors[0].grip, 1)
  assert.equal(replica.actors[1].grippedBy, 0)
  assert.equal(a.last('events').events.at(-1).type, 'grip')
})

test('a throw sent before grip expiration but delivered at or after it cannot become a fresh technique', () => {
  for (const extra of [0, 2, 25]) {
    const { h, a, g, me } = privatePair()
    g.actors.length = 2
    Object.assign(g.actors[1], { x: me.x, z: me.z - 1, y: me.y })
    a.binary({ mask: 2, tap: 128, release: 128, seq: 1 })
    for (let i = 0; i < 9; i++) h.tick()
    assert.equal(me.grip, 1)
    const expiry = me.gripUntil
    while (g.tick < expiry - 1 + extra) h.tick()
    a.binary({
      mask: 0,
      tap: 128,
      release: 128,
      parent: 1,
      seq: 2,
      tick: expiry - 3,
    })
    for (let i = 0; i < 6; i++) h.tick()
    assert.equal(me.serial, 1)
    assert.equal(me.grip, -1)
    assert.equal(g.actors[1].hp, 197)
  }
})

test('0, 100 and 200 ms round trips with jitter preserve aimed throws, hit counts and join-order symmetry', () => {
  for (const rtt of [0, 100, 200])
    for (const attacker of [0, 1]) {
      const h = harness(),
        a = h.player('create', { fill: false })
      const code = a.last('lobby').code,
        b = h.player('join', { code })
      a.input({ type: 'launch' })
      const g = h.rooms.get(code).game
      g.actors.length = 2
      const sender = [a, b][attacker],
        p = g.actors[attacker],
        q = g.actors[1 - attacker]
      const { x, y, z } = g.actors[0]
      Object.assign(p, { x, y, z })
      Object.assign(q, { x, y, z: z - 1 })
      const tick = () => h.advance(1000 / 30)
      let seq = 0
      const send = (packet, lag) => {
        const frame = { ...packet, seq: ++seq, parent: p.serial, tick: g.tick }
        for (let i = 0; i < lag; i++) tick()
        sender.binary(frame)
        sender.binary(frame)
        tick()
      }
      const wait = Math.round((rtt * 30) / 2000)
      send({ tap: 128, mask: 2, release: 128, yaw: 0 }, wait)
      for (let i = 0; i < 8; i++) tick()
      assert.equal(p.grip, q.id)
      for (let i = 0; i < wait; i++) tick()
      send(
        { tap: 128, mask: 0, release: 128, yaw: Math.PI / 2 },
        wait + (rtt ? 1 : 0),
      )
      send({ mask: 0, tap: 0, yaw: -Math.PI / 2 }, 0)
      for (let i = 0; i < 6; i++) tick()
      assert.equal(p.grip, -1)
      assert.equal(q.grippedBy, -1)
      assert.equal(p.serial, 2)
      assert.equal(q.hp, 187)
      assert(q.vx > 12)
      assert(Math.abs(q.vz) < 0.1)
    }
})

test('reconciliation observes exact stun and lock ticks and does not advance a repeated held frame twice', () => {
  const users = [{ name: 'Test', k: 0 }]
  for (const timer of ['stun', 'lock']) {
    const g = new Arena(users, 'roam')
    const copy = new Arena(users, 'roam')
    const p = g.actors[0],
      q = copy.actors[0],
      history = movementHistory()
    const move = { mask: 1, tap: 0, yaw: 0, release: 0 }
    p[timer] = 2 / 30
    const snap = encode(g, 0)
    history.record(move)
    history.record(move)
    history.record(move)
    history.reconcile(q, decode(snap, copy, 0))
    for (let n = 0; n < 3; n++) g.step([move])
    assert.equal(q[timer], 0)
    assert(Math.abs(p.z - q.z) < 0.001)
    assert(Math.abs(p.vz - q.vz) < 0.001)
    const later = encode(g, 0, new Map(), 1, 0, null, 2)
    history.reconcile(q, decode(later, copy, 0))
    assert(Math.abs(p.z - q.z) < 0.001)
    assert(Math.abs(p.vz - q.vz) < 0.005)
    // A fresh press overtaking an older snapshot still fires once.
    history.record({ ...move, mask: 1, tap: 16, release: 16 })
    history.reconcile(
      q,
      decode(encode(g, 0, new Map(), 1, 0, null, 3), copy, 0),
    )
    assert.equal(q.casts, 1)
  }
})

test('a focus reset cannot be coalesced away when a new press arrives in the same batch', () => {
  const q = new InputQueue()
  q.receive(controls({ seq: 1, tap: 32, mask: 32 }), 0)
  assert.equal(q.next(0).tap, 32)
  q.receive(controls({ seq: 2, cancel: true }), 1)
  q.receive(controls({ seq: 3, tap: 16, release: 16 }), 1)
  assert.equal(q.next(1).cancel, true)
  assert.equal(q.ack, 2)
  assert.equal(q.next(2).tap, 16)
  assert.equal(q.ack, 3)
})

test('a spectator sees contacts for the chosen surviving rival and cannot use their controls', () => {
  const h = harness(),
    a = h.player('create', { fill: false })
  const code = a.last('lobby').code
  const b = h.player('join', { code })
  h.player('join', { code })
  a.input({ type: 'launch' })
  const g = h.rooms.get(code).game
  g.actors.length = 3
  const [p, q, r] = g.actors
  g.hurt(q, p, 999)
  a.input({ type: 'watch', id: 1 })
  a.binary({ mask: 16, tap: 16 })
  Object.assign(r, { x: q.x, z: q.z - 1, y: q.y })
  b.binary({ mask: 0, tap: 64, release: 64 })
  h.tick()
  const impact = q.attack.when
  while (g.tick < impact) h.tick()
  assert(
    a
      .last('events')
      .events.some((e) => e.type === 'hit' && e.a === q.id && e.b === r.id),
  )
  assert.equal(q.casts, 0)
  assert.equal(p.casts, 0)
})
