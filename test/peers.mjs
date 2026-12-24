// End-to-end WebSockets through two isolated browser profiles. No database
// credentials, public matchmaking or live score writes are used here.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { preview } from 'vite'
import { createHost } from '../server/host.js'
import { runClock } from '../server/clock.js'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
const output = process.argv[2]
if (output) await mkdir(output, { recursive: true })
const capture = (p, file) =>
  output && p.screenshot({ path: join(output, file + '.png') })
const previewServer = await preview({
  base: './',
  preview: { host: '127.0.0.1', port: 4198, strictPort: true },
})
const base = previewServer.resolvedUrls.local[0]
let scores = 0
const host = createHost({
  origins: [new URL(base).origin],
  save: async () => {
    scores++
  },
})
host.http.listen(8787, '127.0.0.1')
await once(host.http, 'listening')
const stop = runClock(host.tick)
let browser
async function until(test, label) {
  for (let i = 0; i < 200; i++) {
    if (test()) return
    await sleep(25)
  }
  throw Error('Timed out waiting for ' + label)
}
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: [
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  })
  const pages = await Promise.all([0, 1].map(() => browser.newPage()))
  const errors = []
  for (const page of pages) {
    page.setDefaultTimeout(12000)
    page.on('pageerror', (e) => errors.push(e.message))
  }
  for (const fill of [false, true]) {
    const [a, b] = pages
    await a.goto(base)
    await a.fill('#name', 'Aster')
    await a.click('[data-mode=private]')
    await a.locator('#fill').setChecked(fill, { force: true })
    await a.click('#play')
    await a.waitForSelector('#launch')
    assert.ok(await a.isDisabled('#launch'))
    const room = [...host.rooms.values()][0]
    await b.goto(base + '?room=' + room.code)
    await b.fill('#friendName', 'Indigo')
    await b.click('#joinForm .cta')
    await a.click('#launch')
    for (const page of pages) await page.waitForSelector('#alive')
    const g = room.game
    const [p, q] = g.actors
    assert.equal(g.actors.filter((r) => !r.hench).length, fill ? 10 : 2)
    for (const r of g.actors.slice(2)) if (r.hench) r.hp = 0
    if (fill) {
      p.hp = 0
      await a.waitForFunction(
        () => document.getElementById('count').textContent === 'Spectating',
      )
      await a.keyboard.press('m')
      await until(() => room.clients[0].watch >= 0, 'spectator view')
      await capture(a, 'Spectator')
      for (const r of g.actors.slice(2)) r.hp = 0
      await b.getByText('Victory', { exact: true }).waitFor()
    } else {
      await a.keyboard.down('w')
      await a.keyboard.down('Space')
      await until(() => p.casts > 0 && p.rope, 'server latch')
      const n = p.casts
      await sleep(240)
      assert.equal(p.casts, n)
      assert.ok(p.rope)
      await a.keyboard.up('Space')
      await until(() => !p.rope && !(p.held & 16), 'Space release')
      await a.keyboard.up('w')
      const spot = { x: q.x, y: q.y, z: q.z }
      Object.assign(p, spot, {
        vx: 0,
        vy: 0,
        vz: 0,
        ground: true,
        z: spot.z + 1,
      })
      await sleep(180)
      await a.keyboard.down('m')
      await until(() => q.hp < 200, 'contact')
      await sleep(380)
      await a.keyboard.up('m')
      assert.equal(q.hp, 194)
      await b.waitForFunction(() =>
        document.getElementById('hp').textContent.startsWith('194'),
      )
      await Promise.all([capture(a, 'Player-One'), capture(b, 'Player-Two')])
      p.hp = q.hp = 1
      g.tick = 270 * 30 - 2
      for (const page of pages)
        await page.getByText('Draw', { exact: true }).waitFor()
      await capture(a, 'Draw')
    }
    await until(() => !host.rooms.size, 'room cleanup')
    console.log(
      'PASS',
      fill
        ? 'filled room, spectator switch and winner'
        : 'duel, sustained cast, release, one held strike and double knockout',
    )
  }
  assert.equal(scores, 2)
  assert.deepEqual(errors, [])
} finally {
  stop()
  await browser?.close()
  for (const ws of host.wss.clients) ws.terminate()
  host.wss.close()
  host.http.close()
  await previewServer.close()
}
