import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Arena, dist, integrate } from '../src/sim.js'
import { floor } from '../src/island.js'
import {
  courier,
  intercept,
  jobState,
  marks,
  powers,
  syncJobs,
  tracked,
  trigger,
  visit,
} from '../src/discovery.js'
import { protocol, controls, decode, encode } from '../src/wire.js'
import { createHost } from '../server/host.js'

const players = [
  { name: 'Skyline', k: 0 },
  { name: 'Orbit', k: 3 },
]
const arena = (fill = false, seed = 421) =>
  new Arena(players, 'royale', seed, fill)
const time = (g, tick) => {
  g.tick = tick
  g.t = tick / 30
}
const moveTo = (p, { x, y, z }) => Object.assign(p, { x, y, z })
const collect = (g, p, spot) => visit(g, moveTo(p, spot))
const markers = (g, p, kind) => marks(g, p, true).filter((m) => m.kind === kind)
const events = (g, type) => g.events.filter((e) => e.type === type)
const json = (x) => JSON.parse(JSON.stringify(x))

test('seeded city activities and courier routes agree on client and server', () => {
  for (const [seed, fill] of [
    [421, true],
    [98765, false],
  ]) {
    const g = arena(fill, seed),
      h = arena(fill, seed)
    assert.deepEqual(g.jobs, h.jobs)
    assert.deepEqual(
      new Set(g.jobs.caches.map((c) => c.power)),
      new Set([1, 2, 3, 4]),
    )
    for (const c of g.jobs.caches) assert.equal(c.y, floor(c.x, c.z, 0.55))
    const initial = courier(g)
    let last = initial
    for (let tick = 1; tick <= 960; tick++) {
      time(g, tick)
      const now = courier(g)
      assert.ok(now.y > floor(now.x, now.z, 0.55))
      assert.ok(
        dist(now, last) < 1.5,
        'courier should fly continuously, including across loop seam',
      )
      last = now
    }
    assert.deepEqual(last, initial)
  }
})

test('race requires successive same-lane gates and a single winner across both lanes', () => {
  const g = arena(true),
    [a, , bot] = g.actors,
    [left, right] = g.jobs.lanes
  assert.equal(bot.bot, true)
  assert.equal(bot.hench, false)
  collect(g, a, right[2])
  assert.equal(a.gate, 0)
  collect(g, a, left[0])
  collect(g, a, right[1])
  assert.equal(a.gate, 1)
  assert.deepEqual(
    markers(g, a, 'race').map((m) => m.lane),
    [0],
  )
  collect(g, a, left[1])
  collect(g, bot, right[0])
  collect(g, bot, right[1])
  assert.deepEqual([a.gate, bot.gate], [2, 2])
  collect(g, bot, right[2])
  collect(g, a, left[2])
  assert.deepEqual([bot.item, a.item], [1, 0])
  assert.equal(events(g, 'find').length, 1)
  assert.ok(g.actors.every((p) => !p.gate))
  assert.equal(markers(g, a, 'race').length, 0)
  time(g, 38 * 30)
  assert.equal(markers(g, a, 'race').length, 2)
  g.ai(bot)
  assert.equal(bot.boost, 1, 'AI must activate its own Rush')
})

test('stronghold requires every guard neutralized, flares once, and remains closed', () => {
  const g = arena(),
    [a, b] = g.actors
  const { fort, guardIds } = g.jobs
  const guards = guardIds.map((id) => g.actors[id])
  assert.equal(guards.length, 3)
  assert.ok(guards.every((guard) => guard.hench && dist(guard, fort) < 5))
  g.hurt(a, guards[0], 100)
  g.hurt(b, guards[1], 100)
  collect(g, b, fort)
  assert.equal(b.item, 0)
  assert.equal(markers(g, b, 'fort')[0].left, 1)
  guards[2].owner = a.id
  collect(g, b, fort)
  collect(g, a, fort)
  assert.deepEqual([a.item, b.item], [0, 4])
  assert.deepEqual(
    events(g, 'flare').map((e) => e.a),
    [b.id],
  )
  time(g, 6000)
  collect(g, a, fort)
  assert.equal(a.item, 0)
  assert.equal(markers(g, a, 'fort').length, 0)
  const solo = new Arena(players.slice(0, 1), 'roam')
  assert.equal(markers(solo, solo.actors[0], 'fort').length, 0)
})

test('courier interception uses strike range, drops a parcel, and rewards only the first catcher', () => {
  const g = arena(),
    [a, b] = g.actors
  time(g, 26)
  const flight = courier(g)
  moveTo(a, flight)
  a.y += 65
  intercept(g, a, 42)
  assert.equal(g.jobs.drop, 0)
  a.y = flight.y + 9
  intercept(g, a, 17)
  assert.equal(g.jobs.drop, 26)
  assert.equal(events(g, 'parcel').length, 1)
  intercept(g, b, 1000)
  assert.equal(events(g, 'parcel').length, 1)
  time(g, 26 + 30 * 10)
  const parcel = courier(g)
  assert.deepEqual([parcel.x, parcel.z], [flight.x, flight.z])
  assert.equal(parcel.y, floor(parcel.x, parcel.z, 0.55) + 1)
  collect(g, b, parcel)
  collect(g, a, parcel)
  assert.deepEqual([a.item, b.item, g.jobs.drop], [0, 3, 0])
  assert.equal(markers(g, b, 'drone').length, 0)
  trigger(g, b)
  assert.equal(b.boost, 3)
  assert.equal(b.until - g.tick, 90)
  time(g, b.until - 1)
  g.step()
  assert.equal(b.boost, 0)
  time(g, 26 + 30 * (10 + 22))
  assert.equal(markers(g, b, 'drone').length, 1)
})

test('the signal cache appears at 35 seconds and respects its shared 43 second cooldown', () => {
  const g = arena(),
    [a, b] = g.actors
  const signal = g.jobs.signal
  time(g, 35 * 30 - 1)
  collect(g, a, signal)
  assert.equal(a.item, 0)
  assert.equal(markers(g, b, 'signal').length, 0)
  time(g, 35 * 30)
  g.tracking = 'signal'
  assert.equal(tracked(g, b).kind, 'signal')
  collect(g, a, signal)
  collect(g, b, signal)
  assert.deepEqual([a.item, b.item], [2, 0])
  time(g, 78 * 30 - 1)
  collect(g, b, signal)
  assert.equal(b.item, 0)
  time(g, 78 * 30)
  collect(g, b, signal)
  assert.equal(b.item, 2)
})

test('locker ownership, single item slot, use key, and respawn are authoritative', () => {
  const g = arena(),
    [a, b] = g.actors,
    [cache, other] = g.jobs.caches
  moveTo(a, cache)
  moveTo(b, cache)
  g.step()
  const claimed = [a, b].find((p) => p.item)
  assert.equal(events(g, 'find').length, 1)
  assert.equal(claimed.item, cache.power)
  const rival = claimed === a ? b : a
  assert.equal(rival.item, 0)
  collect(g, claimed, other)
  assert.equal(claimed.item, cache.power)
  assert.ok(!g.jobs.lockers[1])
  const input = []
  input[claimed.id] = { mask: 0, tap: 8192, yaw: 0 }
  g.step(input)
  assert.deepEqual([claimed.item, claimed.boost], [0, cache.power])
  assert.equal(events(g, 'boost').length, 1)
  assert.equal(claimed.until, g.tick + 30 * powers[cache.power].seconds)
  assert.ok(!g.jobs.lockers[1])
  time(g, 50 * 30)
  visit(g, rival)
  assert.equal(rival.item, 0)
  time(g, 50 * 30 + 1)
  visit(g, rival)
  assert.equal(rival.item, cache.power)
})

test('henchmen and eliminated players cannot loot, progress races, or activate boosts', () => {
  const g = arena(),
    [a, b, hench] = g.actors
  time(g, 1100)
  g.hurt(a, b, 300)
  const j = g.jobs
  const old = j.version
  for (const q of [b, hench]) {
    for (const point of [...j.lanes[0], j.caches[0], j.signal])
      collect(g, q, point)
    assert.deepEqual([q.gate, q.item], [0, 0])
    q.item = 1
    trigger(g, q)
    assert.equal(q.boost, 0)
  }
  intercept(g, moveTo(hench, courier(g)), 10)
  assert.equal(j.drop, 0)
  assert.equal(j.version, old)
})

test('out-of-ring jobs cannot be tracked, intercepted, or collected', () => {
  const g = arena(),
    a = g.actors[0]
  time(g, 1100)
  g.ring = { x: 760, z: 1600, r: 8 }
  for (const point of [
    g.jobs.caches[0],
    g.jobs.signal,
    ...g.jobs.lanes[0],
    courier(g),
  ]) {
    collect(g, a, point)
    intercept(g, a, 20)
    assert.deepEqual(marks(g, a, true), [])
    assert.equal(tracked(g, a), null)
  }
  assert.deepEqual([a.item, a.gate, g.jobs.drop], [0, 0, 0])
})

test('Rush increases sustained speed by 15% and expires without a second activation', () => {
  const g = arena(),
    a = g.actors[0],
    base = { ...a }
  a.item = 1
  trigger(g, a)
  const order = { mask: 1, yaw: 0 }
  for (let i = 0; i < 10; i++) integrate(base, order)
  for (let i = 0; i < 10; i++) integrate(a, order)
  assert.ok(Math.abs(a.vz / base.vz - 1.15) < 1e-5)
  trigger(g, a)
  assert.equal(events(g, 'boost').length, 1)
  time(g, 179)
  visit(g, a)
  assert.equal(a.boost, 1)
  g.step()
  assert.equal(a.boost, 0)
})

test('Guard absorbs 18, ignores ring damage, and Rage counts only three damaging rival hits', () => {
  const g = arena(),
    [a, b, hench] = g.actors
  a.item = 4
  b.item = 2
  trigger(g, a)
  trigger(g, b)
  const hp = b.hp
  g.hurt(a, hench, 5)
  g.hurt(b, b, 3)
  g.hurt(a, b, 12)
  assert.deepEqual([b.hp, b.uses, a.uses], [hp - 3, 6, 3])
  g.hurt(a, b, 9)
  assert.deepEqual([b.hp, b.boost, a.uses], [hp - 9, 0, 2])
  for (let i = 0; i < 3; i++) g.hurt(a, b, 1)
  assert.deepEqual([a.boost, a.uses, b.hp], [0, 0, hp - 18])
})

test('JSON job updates and binary snapshots reconstruct human, bot, guard and parcel state', () => {
  const server = arena(true),
    client = arena(true)
  const [a, b, bot, runner, agent] = server.actors
  time(server, 1250)
  const j = server.jobs
  collect(server, bot, j.caches[9])
  trigger(server, bot)
  collect(server, runner, j.lanes[1][0])
  collect(server, agent, j.signal)
  for (const i of j.guardIds) server.hurt(a, server.actors[i], 99)
  collect(server, a, j.fort)
  trigger(server, a)
  intercept(server, moveTo(b, courier(server)), 20)
  assert.deepEqual(
    [a.boost, runner.gate, runner.lane, agent.item],
    [4, 1, 1, 2],
  )
  assert.ok(bot.boost && j.drop && j.lockers[9])
  const packet = json(jobState(server))
  assert.equal(packet.type, 'jobs')
  syncJobs(client, packet.data)
  decode(encode(server, 1), client, 1)
  assert.equal(client.jobs.raid, Infinity)
  assert.deepEqual(json(jobState(client)), packet)
  assert.deepEqual(courier(client), courier(server))
  for (const p of server.actors.filter((p) => !p.hench))
    assert.deepEqual(
      marks(client, client.actors[p.id], true),
      marks(server, p, true),
    )
  assert.equal(client.actors.filter((p) => p.hench && p.boost).length, 0)
})

test('the host transmits the use input and job mutations once to each peer, without idle repeats', (t) => {
  const host = createHost({ clock: () => 1000, save: async () => {} })
  function peer(i, msg) {
    const ws = new EventEmitter(),
      updates = []
    ws.readyState = 1
    ws.send = (data) => {
      if (typeof data === 'string') {
        const packet = JSON.parse(data)
        if (packet.type === 'jobs') updates.push(packet)
      }
    }
    ws.close = () => {
      ws.readyState = 3
      ws.emit('close')
    }
    host.wss.emit('connection', ws)
    t.after(() => ws.close())
    ws.emit(
      'message',
      Buffer.from(
        JSON.stringify({
          ...msg,
          protocol,
          guest: '00000000-0000-4000-8000-00000000000' + i,
        }),
      ),
      false,
    )
    return {
      updates,
      input: (o) => ws.emit('message', Buffer.from(controls(o)), true),
      launch: () => ws.emit('message', Buffer.from('{"type":"launch"}'), false),
    }
  }
  const a = peer(0, { type: 'create', fill: false }),
    room = [...host.rooms.values()][0]
  const b = peer(1, { type: 'join', code: room.code })
  a.launch()
  // Keep lobby setup real. Substitute a fixed-seed arena for the random match seed.
  const g = (room.game = arena())
  moveTo(g.actors[1], g.jobs.caches[0])
  host.tick()
  assert.equal(b.updates.length, 1)
  b.input({ mask: 0, tap: 8192, release: 8192, yaw: 0, seq: 1 })
  host.tick()
  assert.equal(g.actors[1].boost, g.jobs.caches[0].power)
  assert.equal(b.updates.length, 2)
  assert.deepEqual(a.updates, b.updates)
  assert.deepEqual(b.updates.at(-1), json(jobState(g)))
  for (let i = 0; i < 10; i++) host.tick()
  assert.equal(a.updates.length, 2)
})

test('Guard expiry takes effect before incoming attacks in both join orders', () => {
  for (const defender of [0, 1]) {
    for (const remaining of [1, 0]) {
      const g = arena()
      g.actors.length = 2
      const q = g.actors[defender],
        attacker = g.actors[1 - defender]
      moveTo(q, { x: 12, y: 256, z: -5 })
      moveTo(attacker, { x: 12, y: 256, z: -1 })
      const hp = q.hp
      q.item = 2
      trigger(g, q)
      time(g, 10)
      const input = []
      input[attacker.id] = { mask: 64, yaw: 0 }
      g.step(input)
      assert.ok(attacker.action)
      q.until = attacker.attack.when + remaining
      while (g.tick < q.until - remaining) g.step()
      assert.equal(q.hp === hp, remaining === 1)
      assert.equal(q.boost, remaining === 1 ? 2 : 0)
    }
  }
})

test('temporary powers expire and trigger state updates during ferry travel', () => {
  const g = arena(),
    a = g.actors[0]
  a.item = 2
  trigger(g, a)
  time(g, a.until - 2)
  Object.assign(a, { trip: 1, ferry: 0.3 })
  g.step()
  assert.equal(a.boost, 2)
  const version = g.jobs.version
  g.step()
  assert.equal(a.trip, 1)
  assert.equal(a.boost, 0)
  assert.equal(a.uses, 0)
  assert.ok(g.jobs.version > version)
})
