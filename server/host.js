import { createServer } from 'node:http'
import { randomInt } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { releaseCrew, Arena } from '../src/sim.js'
import { releaseGrip } from '../src/combat.js'
import { InputQueue } from './inputs.js'
import { jobState } from '../src/discovery.js'
import { encode, protocol } from '../src/wire.js'
import { record, leaders } from './records.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () =>
  Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('')
const guestId =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const lobbyTTL = 300_000
const minPlayers = 2,
  maxPlayers = 10

// A lobby can change hosts. Once the match starts, actor IDs never change.
export function createHost({
  origins = (
    process.env.ORIGINS ||
    'http://localhost:5173,http://127.0.0.1:5173,https://domenico-labaki.github.io'
  )
    .split(',')
    .map((x) => x.trim()),
  maxRooms = Number(process.env.MAX_ROOMS || 2),
  save = record,
  standings = leaders,
  clock = Date.now,
} = {}) {
  const rooms = new Map()
  let bytes = 0
  const http = createServer(async (req, res) => {
    const origin = req.headers.origin
    if (origins.includes(origin))
      res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    if (req.url === '/health')
      res.end(
        JSON.stringify({
          ok: true,
          protocol,
          rooms: rooms.size,
          database: !!process.env.DATABASE_URL,
          bytesSinceBoot: bytes,
        }),
      )
    else if (req.url === '/leaders' && origins.includes(origin)) {
      try {
        res.end(JSON.stringify(await standings()))
      } catch {
        res.writeHead(503).end('null')
      }
    } else res.writeHead(404).end('{}')
  })
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 512,
    perMessageDeflate: false,
  })
  http.on('upgrade', (req, socket, head) => {
    if (
      req.url !== '/play' ||
      !origins.includes(req.headers.origin) ||
      wss.clients.size >= maxRooms * maxPlayers + 4
    )
      return socket.destroy()
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws))
  })
  function send(ws, data) {
    if (ws.readyState !== 1) return
    if (ws.bufferedAmount > 24000) {
      ws.terminate()
      return
    }
    const msg = data instanceof Uint8Array ? data : JSON.stringify(data)
    bytes += Buffer.byteLength(msg) + 4
    ws.send(msg)
  }
  function broadcast(room, msg) {
    for (const c of room.clients) send(c.ws, msg)
  }
  function lobby(r) {
    if (r.quick && r.clients.length < minPlayers) r.deadline = 0
    if (r.quick && r.clients.length >= minPlayers && !r.deadline)
      r.deadline = clock() + 12000
    const names = r.clients.map((c) => c.name)
    const startIn =
      r.quick && r.deadline
        ? Math.max(0, Math.ceil((r.deadline - clock()) / 1000))
        : 0
    r.clients.forEach((c, i) =>
      send(c.ws, {
        type: 'lobby',
        host: i === 0,
        fill: r.fill,
        practice: r.practice,
        code: r.code,
        quick: r.quick,
        names,
        startIn,
      }),
    )
  }
  function launch(r) {
    if (
      r.game ||
      r.clients.length < minPlayers ||
      r.clients.some((c) => c.ws.readyState !== 1)
    )
      return
    const users = r.clients.map(({ name, k }) => ({ name, k })),
      seed = randomInt(1e8)
    r.game = new Arena(users, 'royale', seed, r.fill)
    r.roster = r.clients.map(({ guest, name }, id) => ({ guest, name, id }))
    r.clients.forEach((c, i) => {
      c.id = i
      c.last = clock()
      c.intent = new InputQueue(r.game.actors[i].yaw)
      send(c.ws, {
        type: 'start',
        seed,
        users,
        id: i,
        fill: r.fill,
        practice: r.practice,
      })
    })
  }
  wss.on('connection', (ws) => {
    let c,
      r,
      count = 0,
      now = clock()
    ws.on('error', () => ws.terminate())
    const stop = (reason) => ws.close(4000, reason)
    const timeout = setTimeout(() => stop('Join timed out'), 12000)
    ws.on('message', (buf, binary) => {
      if (ws.readyState !== 1) return
      if (clock() - now >= 1000) {
        now = clock()
        count = 0
      }
      if (++count > 60) return stop('Too many messages')
      if (binary) {
        if (c && r.game && c.intent.receive(buf, r.game.tick)) c.last = clock()
        return
      }
      let m
      try {
        m = JSON.parse(buf.toString())
      } catch {
        return stop('Invalid request')
      }
      if (c) {
        if (r.game) {
          if (
            m?.type === 'watch' &&
            !r.game.actors[c.id].hp &&
            Number.isInteger(m.id)
          ) {
            const focus = r.game.actors[m.id]
            if (focus?.hp && !focus.hench) c.watch = focus.id
          }
          return
        }
        if (r.quick || r.clients[0] !== c) return
        if (
          m?.type === 'fill' &&
          typeof m.fill === 'boolean' &&
          r.fill !== m.fill
        ) {
          r.fill = m.fill
          lobby(r)
        }
        if (m?.type === 'launch') launch(r)
        return
      }
      if (
        !['quick', 'create', 'join'].includes(m?.type) ||
        typeof m.guest !== 'string' ||
        !guestId.test(m.guest)
      )
        return stop('Invalid guest')
      if (m.protocol !== protocol)
        return stop(
          'The game has been updated. Refresh this page before joining.',
        )
      const guest = m.guest.toLowerCase()
      const name =
        typeof m.name === 'string'
          ? Array.from(m.name.replace(/[^\p{L}\p{N}_ .-]/gu, ''))
              .slice(0, 16)
              .join('')
              .trim()
          : ''
      if (m.type === 'join') {
        r = rooms.get(m.code)
        if (!r || r.quick || r.game || r.clients.length >= maxPlayers)
          return stop('Room closed, full or missing')
      } else {
        if (m.type === 'quick')
          r = [...rooms.values()].find(
            (a) =>
              a.quick &&
              !a.game &&
              a.fill === (m.fill !== false) &&
              a.clients.length < maxPlayers,
          )
        if (!r) {
          if (rooms.size >= maxRooms)
            return stop('City full. Try another round shortly.')
          let key = code()
          while (rooms.has(key)) key = code()
          r = {
            code: key,
            clients: [],
            quick: m.type === 'quick',
            fill: m.fill !== false,
            practice: m.type === 'create' && m.practice === true,
            created: clock(),
            deadline: 0,
          }
          rooms.set(key, r)
        }
      }
      if (r.clients.some((a) => a.guest === guest))
        return stop('You are already in this room')
      clearTimeout(timeout)
      c = {
        ws,
        name: name || 'Guest',
        guest,
        k: [0, 1, 2, 3].includes(m.k) ? m.k : 0,
        watch: -1,
        prev: new Map(),
        last: clock(),
      }
      r.clients.push(c)
      lobby(r)
      if (r.clients.length === maxPlayers) launch(r)
    })
    ws.on('close', () => {
      clearTimeout(timeout)
      if (!c) return
      const g = r.game
      if (g && !g.done && g.actors[c.id].hp) {
        releaseGrip(g, g.actors[c.id])
        g.actors[c.id].hp = 0
        releaseCrew(g.actors, c.id)
        // Leaving a live match forfeits this slot. A disconnect alone must
        // never credit the remaining player with a leaderboard victory.
        r.roster[c.id].quit = true
        if (g.actors.filter((a) => !a.hench && a.hp).length < 2)
          r.forfeit = true
      }
      r.clients = r.clients.filter((a) => a !== c)
      if (!r.clients.length && rooms.get(r.code) === r) rooms.delete(r.code)
      else if (!r.game) lobby(r)
    })
  })
  let ticks = 0
  function tick() {
    ticks++
    const time = clock()
    for (const r of rooms.values()) {
      const g = r.game
      if (!g) {
        if (r.deadline && time >= r.deadline) launch(r)
        else if (!r.deadline && time - r.created > lobbyTTL) {
          rooms.delete(r.code)
          for (const c of r.clients)
            c.ws.close(4000, r.quick ? 'Queue expired' : 'Lobby expired')
        } else if (ticks % 30 === 0 && r.deadline) lobby(r)
        continue
      }
      const inputs = []
      for (const c of r.clients) {
        if (time - c.last > 45000) c.ws.terminate()
        if (time - c.last > 750) c.intent.cancel()
        inputs[c.id] = c.intent.next(g.tick, g.actors[c.id])
      }
      const version = g.jobs.version
      g.step(inputs)
      if (g.jobs.version !== version) broadcast(r, jobState(g))
      for (const [index, event] of g.events.entries()) {
        event.eventId = g.tick * 1024 + index
        event.serial = g.actors[event.a]?.serial ?? 0
      }
      for (const c of r.clients) {
        const view = g.actors[c.watch]?.hp ? c.watch : c.id
        const events = g.events.filter(
          (e) =>
            e.type === 'flare' ||
            e.a === view ||
            e.b === view ||
            (e.type === 'ko' && !g.actors[e.b].hench),
        )
        for (const e of events) {
          if (e.a !== c.id) continue
          if (e.type === 'grip') {
            c.intent.gripSerial = e.serial & 65535
            c.intent.released = null
          } else if (e.type === 'release') c.intent.released = g.tick & 65535
        }
        // Start the pose immediately, even for an attack faster than the
        // regular 10 Hz stream. Send the two involved actors and the local
        // prediction base. Effects use one unique contact event apiece.
        if (g.tick % 3 === 0 || g.done) {
          send(
            c.ws,
            encode(
              g,
              c.id,
              c.prev,
              c.intent.ack,
              view,
              null,
              c.intent.heldTicks,
            ),
          )
        } else if (events.length) {
          const urgent = new Set()
          for (const e of events) {
            if (
              e.type === 'grip' ||
              e.type === 'release' ||
              e.type === 'swingStart' ||
              e.type === 'counter' ||
              e.type === 'block' ||
              (e.type === 'hit' && e.a !== e.b)
            ) {
              urgent.add(e.a)
              urgent.add(e.b)
            }
          }
          if (urgent.size)
            send(
              c.ws,
              encode(
                g,
                c.id,
                c.prev,
                c.intent.ack,
                view,
                urgent,
                c.intent.heldTicks,
              ),
            )
        }
        const effects = events.filter((e) => e.type !== 'swingStart')
        if (effects.length)
          send(c.ws, { type: 'events', events: effects, tick: g.tick })
      }
      if (g.done) {
        broadcast(r, {
          type: 'end',
          winner: g.winner,
          draw: g.winner === -1 && !r.forfeit,
          forfeit: !!r.forfeit,
          practice: r.practice,
          places: g.actors
            .filter((p) => !p.hench)
            .map((p) => (p.id === g.winner ? 1 : p.place || 0)),
        })
        rooms.delete(r.code)
        const rows = r.roster
          .filter((a) => !a.quit)
          .map(({ guest, name, id }) => ({
            guest,
            name,
            id,
            kills: g.actors[id].kills,
          }))
        if (!r.practice && !r.forfeit && rows.length >= minPlayers) {
          save(rows, g.winner).catch(() =>
            console.error('Score save unavailable'),
          )
        }
        for (const c of r.clients) c.ws.close(1000)
      }
    }
  }
  return { http, wss, tick, rooms }
}
