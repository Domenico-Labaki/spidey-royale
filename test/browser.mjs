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
    await press('g')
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
  await page.click('[data-bind=use]')
  await press('w')
  assert.match(await page.innerText('#keyNote'), /letter other/)
  await press('l')
  assert.equal(await page.innerText('[data-bind=use] kbd'), 'L')
  assert.equal(await page.innerText('[data-bind=moves] kbd'), 'E')
  await page.click('[data-preset=mnb]')
  await press('Escape')
  await roam()
  for (const key of ['m', 'n', 'b']) await press(key)
  assert.equal(await page.locator('dialog').isVisible(), false)
  await press('l')
  assert.equal(await page.locator('#content .row').count(), routes(0).length)
  assert.match(await page.innerText('#content'), /Launch and pursue/i)
  for (let k = 0; k < 4; k++) {
    await page.click('[data-tab="' + k + '"]')
    assert.equal(await page.locator('.moveRow').count(), 36)
    assert.match(await page.innerText('#content'), /Timed dodge/i)
  }
  await press('l')
  await travel()
  await context.setOffline(true)
  await open()
  await roam()
  await travel()
  assert.deepEqual(errors, [])
  console.log(
    'Passed keyboard layout, move list, cached reload and offline borough travel',
  )
} finally {
  await browser?.close()
  await server.close()
}
