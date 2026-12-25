// Render deterministic gameplay in a private Vite build. The control surface
// below only exists in that temporary build, never in the published bundle.
import { build, preview } from 'vite'
import { buttons } from '../src/fighters.js'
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
  import {start as drillRoof} from './island.js'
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
   wallApproach(){
     Object.assign(game.actors[0],{x:drillRoof.x, y:drillRoof.h-4, z:drillRoof.b+0.3, ground:false})
     return drillRoof.h
   },
   storm(){
    const g=game
    g.tick=30*238
    g.t=g.tick/30
    g.finish={x:76,z:76}
   },
   frame({mask=0,tap=0,release=0,angle=0,tilt=.12,view=angle}){
    const g=game, p=game.actors[0]
    g.step([{mask,tap,release,yaw:angle}])
    events(g.events)
    yaw=view;pitch=tilt
    for(let f=0;f<2;f++)draw.game(g,0,yaw,pitch,g.t+f/60,1/60,g.actors[p.focus])
    hud(performance.now())
    return {tick:g.tick,speed:Math.hypot(p.vx,p.vz),x:p.x,y:p.y,z:p.z,ground:p.ground,bomb:p.bombTicks,brake:p.braking,brace:p.brace,wall:p.wall,rope:!!p.rope,ledge:!!p.ledge,
     windup:p.travelTicks, reel:p.retractTicks, queued:p.castQueued, zip:p.zipTicks, yaw:p.yaw, anchor:p.rope?.x, rise:p.vy, ride:p.gliding,combo:p.combo,contact:p.confirmed,action:p.action,lock:p.lock,targetHP:g.actors[1]?.hp}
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
    [0, 37, -0.31, 'Near'],
    [0, 46, 0.1, 'Far'],
    [1, 40, -0.64, 'Cat'],
    [2, 42, -0.78, 'Venom'],
    [3, 45, 0.3, 'Glider'],
  ]) {
    await start(k)
    let t
    for (let tick = 0; tick < release; tick++) {
      t = await step({
        mask: 17,
        tap: tick === 0 ? 16 : 0,
        release: 0,
        view: angle,
        tilt: k === 1 || k === 2 ? 0.035 : 0.15,
      })
      if (k === 0 && name === 'Near' && tick === 1) {
        assert.equal(t.rope, false)
        assert.equal(t.windup, 2)
        await snap('Cast')
      }
      if (k === 0 && name === 'Near' && tick === 4) {
        assert.ok(t.rope)
        await snap('Lock')
      }
      if (tick === 18) await snap(name + '-Arc')
    }
    if (k !== 0) continue
    assert.ok(t.rope)
    t = await step({ mask: 1, release: 16, angle, tilt: 0.27 })
    await snap(name + '-Launch')
    for (let i = 0; i < 95 && !t.ground && !t.ledge; i++)
      t = await step({ mask: 1, angle, tilt: 0.27 })
    for (let i = 0; i < 10; i++) t = await step({ mask: 0, angle, tilt: 0.12 })
    console.log(name, t)
    await snap(name + '-Touchdown')
    assert.ok(t.ground && !t.ledge && t.y === (name === 'Near' ? 41 : 46))
  }
  await start(0)
  let phase
  for (let i = 0; i < 14; i++)
    phase = await step({ mask: 17, tap: i === 0 ? 16 : 0, view: -0.7 })
  const first = phase.anchor
  phase = await step({ mask: 1, release: 16, view: -0.7 })
  assert.ok(!phase.rope && phase.reel === 3)
  phase = await step({ mask: 17, tap: 16, angle: -1.42, view: -0.7 })
  assert.ok(phase.queued && !phase.rope)
  await snap('Retract')
  for (let i = 0; i < 3; i++)
    phase = await step({ mask: 17, angle: -1.42, view: -0.7 })
  assert.ok(phase.windup === 2)
  await snap('Recast')
  for (let i = 0; i < 3; i++)
    phase = await step({ mask: 17, angle: -1.42, view: -0.7 })
  assert.ok(phase.rope && first !== phase.anchor)
  await snap('Reattached')
  for (const air of [false, true]) {
    await start(0)
    if (air) {
      await step({ mask: 32, tap: 32 })
      for (let i = 0; i < 6; i++) await step({ mask: 32 })
    }
    const f = { view: -1.14, tilt: 0 }
    for (let i = 0; i < 11; i++)
      phase = await step({
        ...f,
        mask: 1,
        tap: i === 0 ? 48 : 0,
        release: i === 0 ? 48 : 0,
      })
    assert.ok(phase.zip > 0 && !phase.ground)
    await snap(air ? 'Air-Zip' : 'Ground-Zip')
  }
  await start(0)
  for (let i = 0; i < 16; i++) await step({ mask: 17, tap: i === 0 ? 16 : 0 })
  await step({ mask: 1, release: 16 })
  await step({ mask: 1, tap: 16, release: 16 })
  for (let i = 0; i < 13; i++)
    phase = await step({
      view: -0.18,
      tilt: -0.12,
      mask: 16,
      tap: i === 0 ? buttons.Space | buttons.Brake : 0,
    })
  assert.ok(phase.brace && phase.rope && phase.brake)
  assert.ok(phase.speed > 4)
  await snap('Brake')
  for (let i = 0; i < 16; i++)
    phase = await step({ mask: 16, view: -0.18, tilt: -0.12 })
  assert.ok(phase.brake && phase.speed < 0.01)
  await snap('Balanced')
  await step({ release: 16 })
  await start(0)
  const roofHeight = await page.evaluate(() => window.trial.wallApproach())
  for (let i = 0; i < 25; i++) {
    phase = await step({
      mask: buttons.W | buttons.Climb,
      view: -0.66,
      tilt: -0.14,
    })
    if (phase.ledge) break
  }
  assert.ok(phase.ledge)
  await snap('Lip')
  for (let i = 0; i < 9; i++) {
    phase = await step({ mask: buttons.W, view: -0.66, tilt: -0.14 })
    assert.ok(phase.ground && phase.y === roofHeight)
    if (i === 3) await snap('Pullup')
  }
  await snap('On-Roof')
  await start(3)
  const flight = { view: -0.64, tilt: 0.17 }
  phase = await step({ ...flight, tap: 32, release: 32 })
  for (let i = 0; i < 24 && phase.rise >= 0; i++) phase = await step(flight)
  assert.ok(phase.rise < 0)
  const altitude = phase.y
  for (let i = 0; i < 6; i++)
    phase = await step({ ...flight, mask: 16, tap: i === 0 ? 16 : 0 })
  assert.ok(phase.bomb && phase.ride && phase.rise > 10)
  await snap('Bomb-Lift')
  for (let i = 0; i < 15; i++) phase = await step({ ...flight, mask: 16 })
  assert.ok(phase.y > altitude + 6 && !phase.bomb)
  await start(0, 2)
  await page.evaluate(() => window.trial.storm())
  for (let i = 0; i < 28; i++) await step({ tilt: 0.1, view: 0.7 })
  assert.match(await page.innerText('#danger'), /storm/i)
  await snap('Storm')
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
