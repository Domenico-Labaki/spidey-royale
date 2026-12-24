// Two real clients. Only the temporary build exposes the authoritative
// position immediately after decoding and the predicted position after replay.
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { createHost } from '../server/host.js'
import { mapForRooms } from '../server/regions.js'
import { initialMotion } from '../src/motion.js'
import { once } from 'node:events'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
const outDir = await mkdtemp(join(tmpdir(), 'sr-seam-'))
const probe = {
  name: 'seam-probe',
  enforce: 'pre',
  transform(source, path) {
    if (!path.endsWith('/src/main.js')) return
    return (
      source.replace(
        'prediction.reconcile(a, ack)',
        `
   prediction.reconcile(a, ack)
   window.sample={tick:game.tick,rope:a.rope&&[a.rope.x,a.rope.y,a.rope.z],x:a.x}
   `,
      ) +
      `
   window.setupTest=async()=>{yaw=Math.PI/2;pitch=0;await readyDistrict(507,1150); Object.assign(game.actors[id],{x:507,y:16,z:1150})}
   `
    )
  },
}
const opts = {
  base: './',
  logLevel: 'error',
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4199 },
}
await build({ ...opts, plugins: [probe] })
const server = await preview(opts),
  url = server.resolvedUrls.local[0]
const host = createHost({
  origins: [new URL(url).origin],
  save: async () => {
    throw Error('Unscored only')
  },
})
host.http.listen(8787, '127.0.0.1')
await once(host.http, 'listening')
const refresh = mapForRooms(host.rooms, { stream: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
})
try {
  const pages = await Promise.all([0, 1].map(() => browser.newPage()))
  const [a, b] = pages,
    errors = []
  for (const p of pages) {
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => errors.push(e.message))
  }
  await a.goto(url)
  await a.click('[data-mode=private]')
  await a.locator('#fill').setChecked(false, { force: true })
  await a.click('#play')
  await a.waitForSelector('#launch')
  const room = [...host.rooms.values()][0]
  room.practice = true
  await b.goto(url + '?room=' + room.code)
  await b.fill('#friendName', 'Second')
  await b.click('#joinForm .cta')
  await a.click('#launch')
  for (const p of pages) await p.waitForSelector('#alive')
  const g = room.game
  for (const q of g.actors.slice(2)) q.hp = 0
  const both = (fn) => Promise.all(pages.map(fn))
  let last
  for (const mode of ['cold', 'warm']) {
    for (const p of g.actors.slice(0, 2))
      Object.assign(p, initialMotion(), {
        x: 507,
        y: 16,
        z: 1150,
        yaw: Math.PI / 2,
        vx: 18,
        vz: 0,
        vy: -9,
        ground: false,
        diving: true,
      })
    if (mode === 'cold')
      host.rooms.set('fixture', {
        created: Date.now(),
        clients: [],
        game: { actors: [{ hp: 1, x: 952, z: 1150 }] },
      })
    await Promise.all([
      refresh(),
      both((p) => p.evaluate(() => window.setupTest())),
    ])
    host.rooms.delete('fixture')
    await refresh()
    for (const c of room.clients) {
      c.prev.clear()
      c.intent.cancel()
    }
    await both(async (p) => {
      await p.keyboard.down('v')
      await p.keyboard.down('Space')
      await p.keyboard.up('Space')
    })
    for (
      let i = 0;
      i < 150 &&
      !room.clients.every((c) => c.intent.queue.some((f) => f.tap & 16));
      i++
    )
      await sleep(10)
    assert.ok(
      room.clients.every((c) => c.intent.queue.some((f) => f.tap & 16)),
      'both keyboards sent a fresh cast',
    )
    // Hold the same initial location through input queue setup, then let the
    // actual simulation and WebSockets carry both players across the seam.
    for (let i = 0; i < 9; i++) {
      host.tick()
      await sleep(34)
    }
    await both((p) =>
      p.waitForFunction((t) => window.sample?.tick >= t, g.tick),
    )
    const views = await both((p) => p.evaluate(() => window.sample))
    for (const [i, p] of g.actors.slice(0, 2).entries()) {
      assert.ok(
        p.x > 512 && views[i].x > 512 && p.rope?.x > 512,
        JSON.stringify({ mode, player: i, x: p.x, y: p.y, rope: p.rope }),
      )
      const point = [p.rope.x, p.rope.y, p.rope.z]
      assert.ok(
        views[i].rope &&
          point.every((n, j) => Math.abs(n - views[i].rope[j]) < 0.002),
        JSON.stringify({ views, point }),
      )
    }
    if (last)
      assert.deepEqual(
        views.map((v) => v.rope),
        last,
      )
    last = views.map((v) => v.rope)
    console.log(mode, views)
    await both((p) => p.keyboard.up('v'))
    await sleep(150)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  for (const ws of host.wss.clients) ws.terminate()
  host.http.close()
  host.wss.close()
  await server.close()
}
