// Render deterministic gameplay in a private Vite build. The control surface
// below only exists in that temporary build, never in the published bundle.
import { build, preview } from 'vite'
import { chromium } from 'playwright'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const output = resolve(process.argv[2] || 'replay')
await mkdir(output, { recursive: true })
const outDir = await mkdtemp(join(tmpdir(), 'sr-replay-'))
const inject = {
  name: 'test-only',
  enforce: 'pre',
  transform(s, id) {
    if (!id.endsWith('/src/main.js')) return
    return (
      s.replaceAll('requestAnimationFrame(loop)', 'void 0') +
      `
  window.trial={
   start(k,opponent=-1){
    home();selectHero(k)
    const g=new Arena([{name:'Runner',k},{name:'Rival',k:opponent}],opponent<0?'roam':'royale',421,false)
    if(opponent>=0){
      g.actors.length=2
      const [a,b]=g.actors
      Object.assign(b,{x:a.x,y:a.y,z:a.z-1.4,yaw:Math.PI})
    }
    play(g)
   },
   frame({mask=0,tap=0,release=0,angle=0,tilt=.12,view=angle}){
    const g=game, p=game.actors[0]
    g.step([{mask,tap,release,yaw:angle}])
    events(g.events)
    yaw=view;pitch=tilt
    for(let f=0;f<2;f++)draw.game(g,0,yaw,pitch,g.t+f/60,1/60,g.actors[p.focus])
    hud(performance.now())
    return {tick:g.tick,x:p.x,y:p.y,z:p.z,ground:p.ground,rope:!!p.rope,ledge:!!p.ledge,
     ride:p.gliding,combo:p.combo,contact:p.confirmed,action:p.action,lock:p.lock,targetHP:g.actors[1]?.hp}
   }
  }`
    )
  },
}
const opts = {
  base: './',
  logLevel: 'error',
  build: { outDir },
  preview: { host: '127.0.0.1', port: 43954 },
}
await build({ ...opts, plugins: [inject] })
const server = await preview(opts)
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => window.trial)
  const history = []
  async function snap(name) {
    await page.screenshot({ path: join(output, name + '.png') })
  }
  const start = (k, j = -1) =>
    page.evaluate(([k, j]) => window.trial.start(k, j), [k, j])
  async function step(i) {
    const t = await page.evaluate((i) => window.trial.frame(i), i)
    history.push({ i, t })
    return t
  }
  for (const [k, release, angle, name] of [
    [0, 33, -0.31, 'Near'],
    [0, 43, 0.1, 'Far'],
    [1, 40, 0.1, 'Cat'],
    [2, 42, 0.1, 'Venom'],
    [3, 45, 0.3, 'Glider'],
  ]) {
    await start(k)
    let t
    for (let tick = 0; tick < release; tick++) {
      t = await step({
        mask: 1,
        tap: tick === 0 ? 16 : 0,
        release: tick === 0 ? 16 : 0,
        view: angle,
        tilt: 0.15,
      })
      if (tick === 18) await snap(name + '-Arc')
    }
    if (k !== 0) continue
    assert.ok(t.rope)
    t = await step({ mask: 1, tap: 32, release: 32, angle, tilt: 0.27 })
    await snap(name + '-Launch')
    for (let i = 0; i < 95 && !t.ground && !t.ledge; i++)
      t = await step({ mask: 1, angle, tilt: 0.27 })
    for (let i = 0; i < 10; i++) t = await step({ mask: 0, angle, tilt: 0.12 })
    console.log(name, t)
    await snap(name + '-Touchdown')
    assert.ok(t.ground && !t.ledge && t.y === (name === 'Near' ? 41 : 46))
  }
  for (let k = 0; k < 4; k++) {
    await start(k, (k + 2) % 4)
    const frame = { view: -1.1, tilt: 0.04 }
    let t = await step(frame)
    for (const [key, label] of [
      [64, 'Strike'],
      [128, 'Launch'],
      [32, 'Pursuit'],
      [64, 'Air'],
      [128, 'Slam'],
    ]) {
      if (key !== 32) while (t.lock) t = await step(frame)
      t = await step({ ...frame, tap: key, release: key })
      if (key !== 32)
        for (let i = 0; i < 12 && !t.contact; i++) t = await step(frame)
      if (key !== 32) assert.ok(t.contact, JSON.stringify(t))
      if (label === 'Air' || label === 'Slam' || label === 'Strike')
        await snap('Duel-' + k + '-' + label)
    }
    assert.equal(t.targetHP, 175)
  }
  assert.deepEqual(errors, [])
  await writeFile(join(output, 'recording.json'), JSON.stringify(history))
  console.log(
    'Captured',
    history.length,
    'ticks with two verified landings and four duels.',
  )
} finally {
  await browser?.close()
  await server.close()
}
