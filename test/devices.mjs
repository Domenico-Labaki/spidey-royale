// Input-device emulation in a production build. This validates mapping and
// screen layout. Actual mobile hardware frame rates require separate testing.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
const out = process.argv[2]
if (out) await mkdir(out, { recursive: true })
const server = await preview({
  base: './',
  preview: { host: '127.0.0.1', port: 4184, strictPort: true },
})
let browser
const errors = []
const url = server.resolvedUrls.local[0]
const capture = (p, label) =>
  out && p.screenshot({ path: resolve(out, label + '.png') })
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const [width, height] of [
    [844, 390],
    [390, 844],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1.5,
    })
    p.on('pageerror', (error) => errors.push(error.message))
    p.setDefaultTimeout(9000)
    await p.goto(url)
    await p.tap('[data-mode=solo]')
    await p.tap('#soloRow label')
    await p.tap('#play')
    await p.waitForSelector('#alive')
    const buttons = p.locator('#touch button')
    assert.equal(await buttons.count(), 9)
    for (const b of await buttons.all()) {
      const r = await b.boundingBox()
      assert.ok(
        r.width >= 40 &&
          r.height >= 40 &&
          r.x >= 0 &&
          r.y >= 0 &&
          r.x + r.width <= width &&
          r.y + r.height <= height,
        JSON.stringify(r),
      )
    }
    const cdp = await p.context().newCDPSession(p)
    const box = await p.locator('[data-key=Space]').boundingBox()
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    })
    await p.waitForFunction(() =>
      document.getElementById('hint').textContent.includes('brake'),
    )
    await capture(p, 'Touch-' + width)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await p.waitForFunction(
      () => !document.getElementById('hint').textContent.includes('brake'),
    )
    await p.tap('[data-key=M]')
    await p.tap('[data-key=B]')
    await p.tap('#mini')
    await p.waitForSelector('#atlas')
    await p.close()
    console.log('Touch', width, height, 'passed')
  }
  const p = await browser.newPage()
  p.on('pageerror', (error) => errors.push(error.message))
  await p.addInitScript(() => {
    window.pad = {
      mapping: 'standard',
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
      axes: [0, 0, 0, 0],
    }
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => (window.pad ? [window.pad] : []),
    })
  })
  const down = async (i, d) =>
    p.evaluate(
      async ([i, d]) => {
        window.pad.buttons[i].pressed = d
        for (let f = 0; f < 3; f++)
          await new Promise((r) => requestAnimationFrame(r))
      },
      [i, d],
    )
  const press = async (i) => {
    await down(i, true)
    await down(i, false)
  }
  await p.goto(url)
  p.setDefaultTimeout(8000)
  await p.click('[data-mode=solo]')
  await p.check('#roam')
  await press(0)
  await p.waitForSelector('#alive')
  await down(7, true)
  await p.waitForFunction(() =>
    document.getElementById('hint').textContent.includes('brake'),
  )
  await down(7, false)
  await p.waitForFunction(
    () => !document.getElementById('hint').textContent.includes('brake'),
  )
  await down(4, true)
  await press(7)
  await down(4, false)
  await p.waitForFunction(() =>
    document.getElementById('ability').textContent.includes('Zip'),
  )
  await press(14)
  assert.equal(await p.locator('.moveRow').count(), 36)
  await capture(p, 'Controller')
  await press(1)
  await down(4, true)
  await p.evaluate(() => {
    window.pad = null
  })
  await p.waitForFunction(
    () => !document.getElementById('ability').textContent.includes('Jump'),
  )
  console.log(
    'Controller launch, cast, dismount, move list and disconnect passed',
  )
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
