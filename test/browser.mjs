// Run against a production preview in an isolated, temporary browser profile.
import { chromium } from 'playwright'
import { preview } from 'vite'
import { routes } from '../src/fighters.js'
import assert from 'node:assert/strict'

const server = await preview({
  base: './',
  preview: { host: '127.0.0.1', open: false },
})
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const press = (key) => page.keyboard.press(key)
  const open = async () => {
    await page.goto(server.resolvedUrls.local[0], {
      waitUntil: 'domcontentloaded',
    })
    await page.locator('#loading').waitFor({ state: 'hidden' })
    assert.equal(await page.locator('progress').evaluate((m) => m.value), 100)
    assert.equal(await page.title(), 'Spidey Royale')
    await page.waitForFunction(() => navigator.serviceWorker.controller)
  }
  const roam = async () => {
    await page.click('[data-mode=solo]')
    await page.check('#roam')
    await page.click('#play')
    await page.locator('#alive').waitFor()
  }
  const travel = async () => {
    await press('k')
    await page.locator('#zoomMap').waitFor()
    await press('5')
    await page.locator('dialog').waitFor({ state: 'hidden' })
    await page.waitForFunction(() =>
      /brooklyn/i.test(document.querySelector('#district').textContent),
    )
  }
  await open()
  await page.click('[data-go=help]')
  assert.match(await page.innerText('#content'), /Turn and tilt the camera/)
  await page.click('[data-preset=mnb]')
  await page.click('[data-bind=utility]')
  await press('w')
  assert.match(await page.innerText('#keyNote'), /letter other/)
  await press('j')
  assert.equal(await page.innerText('[data-bind=utility] kbd'), 'J')
  assert.equal(await page.innerText('[data-bind=mobility] kbd'), 'K')
  await page.click('[data-preset=mnb]')
  await press('Escape')
  await roam()
  for (const key of ['m', 'n', 'b']) await press(key)
  assert.equal(await page.locator('dialog').isVisible(), false)
  await page.keyboard.down('k')
  await press('b')
  await page.keyboard.up('k')
  assert.equal(await page.locator('#content .row').count(), routes(0).length)
  assert.match(await page.innerText('#content'), /Launch and pursue/i)
  for (let k = 0; k < 4; k++) {
    await page.click('[data-tab="' + k + '"]')
    assert.equal(await page.locator('.moveRow').count(), 36)
    assert.match(await page.innerText('#content'), /Timed dodge/i)
  }
  await page.keyboard.down('k')
  await press('b')
  await page.keyboard.up('k')
  assert.equal(await page.locator('dialog').isVisible(), false)
  await page.keyboard.down('k')
  for (const key of ['m', 'n', 'j']) await press(key)
  await page.keyboard.up('k')
  assert.equal(await page.locator('dialog').isVisible(), false)
  await page.keyboard.down('Space')
  await page.waitForFunction(() =>
    document.getElementById('hint').innerText.toLowerCase().includes('brake'),
  )
  await page.keyboard.up('Space')
  await page.waitForFunction(
    () =>
      !document
        .getElementById('hint')
        .innerText.toLowerCase()
        .includes('brake'),
  )
  await page.keyboard.down('Shift')
  await press('Space')
  await page.keyboard.up('Shift')
  await page.waitForFunction(() =>
    document.getElementById('ability').textContent.includes('Zip'),
  )
  // Start from a clear rooftop for two rapid taps with no held mask.
  await press('Escape')
  await page.click('#quit')
  await roam()
  await press('Space')
  await press('Space')
  await page.waitForFunction(() =>
    document.getElementById('ability').textContent.includes('Twin brake'),
  )
  await page.waitForFunction(
    () =>
      !document.getElementById('ability').textContent.includes('Twin brake'),
  )
  await press('Escape')
  await page.click('#quit')
  await page.click('#prev')
  await roam()
  await press('Shift')
  await page.waitForFunction(() =>
    document.getElementById('hint').textContent.includes('bomb lift'),
  )
  await page.keyboard.down('Space')
  await page.waitForFunction(() =>
    document.getElementById('ability').textContent.includes('Bomb lift'),
  )
  await page.waitForFunction(() =>
    document.getElementById('ability').textContent.includes('Lift'),
  )
  await page.keyboard.up('Space')
  await travel()
  await context.setOffline(true)
  await open()
  await roam()
  await travel()
  assert.deepEqual(errors, [])
  console.log(
    'Passed keyboard, zip, double-tap brake, bomb lift, moves, cached reload and offline borough travel',
  )
} finally {
  await browser?.close()
  await server.close()
}
