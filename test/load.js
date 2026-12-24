// Usage: npm run bench -- 10 60 off
//        npm run bench -- 10 1800 off soak
// Soak runs two full practice rooms on one ephemeral loopback host.
// For one isolated room use local, dense (crew fight), or spread (cold
// districts, then a 25-actor rooftop). These modes never write scores.
import WebSocket from 'ws'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { protocol, controls, decode, newer } from '../src/wire.js'
import { Arena } from '../src/sim.js'
import { initialMotion } from '../src/motion.js'
import { combatState } from '../src/combat.js'
import { stops } from '../src/regions.js'
import { start as roof } from '../src/island.js'
import { inputCadence } from '../src/controls.js'
import { createHost } from '../server/host.js'
import { runClock } from '../server/clock.js'
import { mapForRooms } from '../server/regions.js'

const n = Number(process.argv[2] || 10),
  duration = Number(process.argv[3] || 60)
const fill = process.argv[4] !== 'off',
  mode = process.argv[5] || 'standard'
assert(Number.isInteger(n) && n >= 2 && n <= 10 && duration > 0)
assert(['standard', 'local', 'soak', 'dense', 'spread'].includes(mode))
const soak = mode === 'soak',
  spread = mode === 'spread'
const convergence = 8
const percentile = (samples, p) => {
  if (!samples.length) return null
  const sorted = Array.from(samples).sort((a, b) => a - b)
  return +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3)
}
const rounded = (n) => +n.toFixed(2)
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
const clock = () => performance.now()
const wsHeader = (bytes) => (bytes < 126 ? 2 : 4)
let url = process.env.WS_URL || 'ws://127.0.0.1:8787/play'
let host, stop, refresh, progress
const costs = [],
  late = []
let peakRss = 0
const total = {
  roomsStarted: 0,
  completed: 0,
  disconnects: 0,
  maxCrew: 0,
  sampled: 0,
  events: 0,
}
const resources = () => {
  const { rss, heapUsed } = process.memoryUsage()
  return {
    rssMiB: rounded(rss / 1048576),
    heapMiB: rounded(heapUsed / 1048576),
    peakRssMiB: rounded(peakRss / 1048576),
    ticks: costs.length,
    tickP95: percentile(costs, 0.95),
    tickP99: percentile(costs, 0.99),
    missed: late.filter((t) => t >= 1000 / 30).length,
    lateP99: percentile(late, 0.99),
  }
}
if (mode !== 'standard') {
  host = createHost({
    save: async () => assert.fail('Practice matches cannot write scores'),
  })
  refresh = mapForRooms(host.rooms, { stream: true })
  host.http.listen(0, '127.0.0.1')
  await once(host.http, 'listening')
  url = 'ws://127.0.0.1:' + host.http.address().port + '/play'
  let f = 0
  stop = runClock(
    () => {
      if (f++ % 10 === 0) refresh()
      // Only the isolated load harness can position actors. No production
      // message can move a guest between districts or award recruits.
      for (const room of host.rooms.values()) {
        const g = room.game
        if (!g) continue
        if (spread && !g.tick) {
          for (const p of g.actors)
            if (!p.hench) {
              const [, x, z] = stops[p.id % stops.length]
              Object.assign(p, { x, z, y: 168, ground: false })
            }
          refresh()
        }
        if (
          (mode === 'dense' && !g.tick) ||
          (spread && g.tick === convergence * 30)
        ) {
          const { x, h: y, z } = roof
          for (const p of g.actors) {
            const a = p.id * 2.4,
              r = p.hench ? 3 : 1.5
            Object.assign(p, initialMotion(), combatState(), {
              x: x + r * Math.sin(a),
              y,
              z: z + r * Math.cos(a),
            })
            if (p.hench) {
              g.hurt(g.actors[0], p, 100)
              g.use(g.actors[0])
            }
          }
        }
        if (g.tick % 30 === 0) {
          ++total.sampled
          peakRss = Math.max(peakRss, process.memoryUsage.rss())
          for (let id = 0; id < n; id++)
            total.maxCrew = Math.max(
              total.maxCrew,
              g.actors.filter((p) => p.owner === id).length,
            )
        }
      }
      host.tick()
    },
    (work, delay) => {
      costs.push(work)
      late.push(delay)
    },
  )
  progress = setInterval(
    () => console.log('progress', JSON.stringify({ ...total, ...resources() })),
    60000,
  )
}
const startTest = clock()
async function runRoom(seconds) {
  total.roomsStarted++
  const clients = []
  let abort
  const failure = new Promise((_, reject) => {
    abort = reject
  })
  let launched = false
  function join(code) {
    const i = clients.length
    const ws = new WebSocket(url, {
      origin: process.env.TEST_ORIGIN || 'http://localhost:5173',
    })
    const pending = [],
      ackTimes = [],
      seen = new Set()
    const cadence = inputCadence()
    let game,
      id,
      start,
      stopInputs,
      seq = 0,
      mask = 0,
      bytes = 0,
      headers = 0,
      up = 0,
      frames = 0,
      old = -1,
      acked = 0,
      lastAck,
      peak = 0,
      second = -1,
      sum = 0,
      deadline
    let resolve
    const completed = new Promise((yes) => {
      resolve = yes
    })
    clients.push({ ws, completed })
    const fail = (why) => {
      if (!start || stopInputs) {
        ++total.disconnects
        abort(new Error('Player ' + i + ': ' + String(why)))
      }
      stopInputs?.()
      clearTimeout(deadline)
    }
    const report = (reason) => {
      if (!stopInputs) return
      const elapsed = (clock() - start) / 1000
      stopInputs()
      stopInputs = null
      clearTimeout(deadline)
      const stats = {
        elapsed: rounded(elapsed),
        rate: rounded(bytes / elapsed),
        frameRate: rounded(frames / elapsed),
        framing: rounded(headers / elapsed),
        up: rounded(up / elapsed),
        ackP95: percentile(ackTimes, 0.95),
        acked,
        peak,
        reason,
      }
      resolve(stats)
    }
    deadline = setTimeout(() => fail('Lobby timeout'), 15000)
    ws.on('open', () =>
      ws.send(
        JSON.stringify({
          name: 'Test ' + i,
          protocol,
          guest: randomUUID(),
          k: i % 4,
          fill,
          type: i ? 'join' : 'create',
          code,
          practice: true,
        }),
      ),
    )
    ws.on('message', (data, binary) => {
      if (!stopInputs && start) return
      if (start) {
        bytes += data.length
        headers += wsHeader(data.length)
        const bucket = Math.floor((clock() - start) / 1000)
        if (bucket !== second) {
          sum = 0
          second = bucket
        }
        sum += data.length
        peak = Math.max(peak, sum)
      }
      if (binary) {
        const ack = decode(data, game, id)
        if (game.tick % 3 === 0) frames++
        if (lastAck != null)
          assert(ack === lastAck || newer(ack, lastAck), 'ack regressed')
        lastAck = ack
        while (pending.length && !newer(pending[0].seq, ack)) {
          const packet = pending.shift()
          ackTimes.push(clock() - packet.sent)
          acked++
        }
        return
      }
      const m = JSON.parse(data)
      if (m.type === 'lobby' && !i) {
        if (clients.length === 1) while (clients.length < n) join(m.code)
        if (m.names.length === n && !launched) {
          launched = true
          ws.send('{"type":"launch"}')
        }
      }
      if (m.type === 'events')
        for (const e of m.events) {
          assert(!seen.has(e.eventId), 'duplicate effect')
          seen.add(e.eventId)
          total.events++
        }
      if (m.type === 'end') report(m.draw ? 'draw' : 'round')
      if (m.type !== 'start') return
      assert.equal(
        m.practice,
        true,
        'Benchmark requires a private unscored room',
      )
      id = m.id
      game = new Arena(m.users, 'royale', m.seed, m.fill)
      assert.equal(game.actors.filter((a) => !a.hench).length, fill ? 10 : n)
      start = clock()
      clearTimeout(deadline)
      deadline = setTimeout(() => report('timer'), seconds * 1000)
      stopInputs = runClock(() => {
        if (ws.readyState !== 1) return
        const player = game.actors[id],
          now = clock()
        const t = Math.floor((now - start) / 50) // retain previous 20 Hz route timings
        const dense =
          mode === 'dense' || (spread && game.tick >= convergence * 30)
        // Long Space holds complete the five-step cast. Shift overlaps
        // some casts for a zip and starts before others to test both orders.
        const next = dense
          ? 0
          : 1 | (t % 34 < 25 ? 16 : 0) | (t % 46 < 6 ? 32 : 0)
        const action =
          t === old
            ? 0
            : dense
              ? t % 8 === 0
                ? 64
                : t % 13 === 0
                  ? 128
                  : 0
              : t % 19 === 0
                ? 64
                : 0
        old = t
        const opponent = game.actors[(id + 1) % n]
        const yaw = dense
          ? Math.atan2(opponent.x - player.x, player.z - opponent.z)
          : Math.atan2(-player.x, player.z) + 0.36
        const input = {
          mask: next,
          tap: action | (next & ~mask),
          release: action | (mask & ~next),
          yaw,
          pitch: 0,
          seq: (seq = (seq + 1) & 65535),
          tick: game.tick,
          parent: player.serial,
        }
        mask = next
        if (!cadence(input)) return
        const msg = controls(input)
        pending.push({ seq, sent: now })
        ws.send(msg)
        up += msg.byteLength
      })
    })
    ws.on('close', (code, reason) => fail(code + ' ' + reason))
    ws.on('error', fail)
  }
  join()
  try {
    const first = await Promise.race([clients[0].completed, failure])
    assert.equal(clients.length, n)
    const results = await Promise.race([
      Promise.all(clients.map((c) => c.completed)),
      failure,
    ])
    total.completed++
    const rates = results.map((r) => r.rate)
    const stats = {
      mode,
      n,
      fill,
      seconds: first.elapsed,
      reason: first.reason,
      downstreamBps: rounded(mean(rates)),
      maxBps: Math.max(...rates),
      peakSecondB: Math.max(...results.map((r) => r.peak)),
      wsHeadersBps: rounded(mean(results.map((r) => r.framing))),
      upstreamBps: rounded(mean(results.map((r) => r.up))),
      minSnapshotsPerSecond: Math.min(...results.map((r) => r.frameRate)),
      worstAckP95ms: Math.max(...results.map((r) => r.ackP95)),
      minAcknowledged: Math.min(...results.map((r) => r.acked)),
    }
    console.log('room', JSON.stringify(stats))
    if (first.elapsed > 2) {
      assert(stats.minSnapshotsPerSecond >= 9)
      assert(stats.minAcknowledged > 0)
    }
    return stats
  } finally {
    clients.forEach((c) => c.ws.close())
  }
}
async function rounds() {
  do {
    const remain = duration - (clock() - startTest) / 1000
    if (remain < 0.25) return
    await runRoom(remain)
    await wait(80)
  } while (soak || spread || mode === 'dense')
}
try {
  await Promise.all(Array.from({ length: soak ? 2 : 1 }, rounds))
} finally {
  if (host) {
    stop()
    clearInterval(progress)
    await refresh()
    console.log(
      'total',
      JSON.stringify({
        ...total,
        ...resources(),
        wallSeconds: rounded((clock() - startTest) / 1000),
        roomsLeft: host.rooms.size,
      }),
    )
    host.http.close()
    assert.equal(host.rooms.size, 0)
  }
}
