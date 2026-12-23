import WebSocket from 'ws'
import { protocol, controls, decode } from '../src/wire.js'
import { Arena } from '../src/sim.js'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const n = Number(process.argv[2] || 10),
  duration = Number(process.argv[3] || 30)
const clients = [],
  host = process.env.WS_URL || 'ws://127.0.0.1:8787/play'
assert(
  Number.isInteger(n) && n >= 2 && n <= 10 && duration > 0,
  'expected 2–10 clients and a positive duration',
)
let launched = false,
  done = 0
function join(code) {
  const ws = new WebSocket(host, {
    origin: process.env.TEST_ORIGIN || 'http://localhost:5173',
  })
  const i = clients.length
  clients.push(ws)
  function report(seconds) {
    if (ws.rate != null) return
    clearInterval(timer)
    ws.rate = bytes / seconds
    console.log('player', i, Math.round(ws.rate), 'B/s', frames, 'frames')
    assert(frames >= Math.floor(seconds * 8))
    done++
    if (done === n) {
      const avg = clients.reduce((sum, c) => sum + c.rate, 0) / n
      console.log(
        'Average B/s',
        avg,
        'projected GB/30h',
        (avg * 108000 * n) / 1e9,
      )
      clients.forEach((s) => s.close())
    }
  }
  let bytes = 0,
    game,
    id,
    timer,
    t = 0,
    frames = 0
  ws.on('open', () =>
    ws.send(
      JSON.stringify({
        name: 'Test ' + i,
        protocol,
        guest: randomUUID(),
        k: i % 4,
        fill: process.argv[4] !== 'off',
        type: i ? 'join' : 'create',
        code,
      }),
    ),
  )
  ws.on('message', (data, binary) => {
    if (binary) {
      decode(data, game, id)
      frames++
      bytes += data.length + 4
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
    if (m.type === 'end') report(game.t)
    if (m.type === 'events' || m.type === 'jobs') bytes += data.length + 4
    if (m.type === 'start') {
      id = m.id
      game = new Arena(m.users, 'royale', m.seed, m.fill)
      assert.equal(game.actors.filter((a) => !a.hench).length, m.fill ? 10 : n)
      timer = setInterval(() => {
        const a = game.actors[id]
        t++
        ws.send(
          controls({
            mask: 1 | (t % 34 < 25 ? 16 : 0),
            tap: t % 19 === 0 ? 64 : t % 46 === 0 ? 32 : 0,
            yaw: Math.atan2(-a.x, a.z) + 0.36,
          }),
        )
        if (t >= duration * 20) report(t / 20)
      }, 50)
    }
  })
  ws.on('close', (status, reason) => {
    clearInterval(timer)
    if (ws.rate == null && !process.exitCode) {
      console.error(status, reason.toString())
      process.exitCode = 1
      clients.forEach((s) => s.close())
    }
  })
}
join()
