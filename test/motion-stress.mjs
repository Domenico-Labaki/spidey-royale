// Run with node test/motion-stress.mjs. Every route starts on one playable
// Manhattan roof. Keep the input stream independent of frame rendering.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readRegion, nearby, stops } from '../src/regions.js'
import {
  dice,
  floor,
  land,
  spawnLots,
  chooseAnchor,
  mountRegion,
  clear,
} from '../src/island.js'
import { buttons as key } from '../src/fighters.js'
import { initialMotion, integrate, zipDuration } from '../src/motion.js'

const seed = 421
const random = dice(seed)
const routes = 1200,
  ticksPerRoute = 1100
const fly = key.W | key.Space
const commands = [
  key.W,
  key.W,
  fly,
  fly,
  key.Space,
  key.W | key.Shift,
  key.W | key.Climb,
  key.W | key.Ctrl,
  key.W | key.D,
  key.W | key.A,
  key.Sprint,
  key.W | key.Sprint,
  key.Shift,
  fly | key.Shift,
  key.Shift | key.Space | key.D,
  key.S | key.Space,
  0,
]
let casts = 0,
  stopsMade = 0,
  launches = 0
for (let route = 0; route < routes; route++) {
  const roof = spawnLots[Math.floor(random() * spawnLots.length)]
  const p = {
    x: roof.x,
    y: roof.h,
    z: roof.z,
    k: route % 4,
    hp: 200,
    ...initialMotion(),
    yaw: 0,
  }
  let yaw = random() * 6,
    mask = fly
  for (let tick = 0; tick < ticksPerRoute; tick++) {
    if (tick % 50 === 0) yaw += random() - 0.5
    if (tick % 8 === 0) mask = commands[Math.floor(random() * commands.length)]
    if (p.wall)
      mask =
        key.W |
        (p.ledge
          ? p.held & key.Shift
            ? 0
            : key.Shift
          : key.Climb | key.Sprint)
    const before = p.y
    if (tick % 90 === 45 && !p.ledge && !p.zipPending && !p.wall) {
      const hold = (route + tick) % 3 === 0
      mask = hold ? key.Space : 0
      integrate(p, {
        mask,
        yaw,
        tap: key.Space | key.Brake,
        release: hold ? 0 : key.Space,
      })
      if (p.braking) stopsMade++
    } else integrate(p, { mask, yaw })
    if (p.zipTicks === zipDuration) launches++
    const surface = floor(p.x, p.z)
    if (
      !Number.isFinite(p.x + p.y + p.z + p.vx + p.vy + p.vz) ||
      (p.y < surface - 0.001 && (surface > 0 || land(p.x, p.z))) ||
      p.vy > 30 ||
      p.vy < -60.1 ||
      (p.brace && (!p.braking || !(p.pending || p.rope))) ||
      (p.retractBrace && !p.retractTicks) ||
      p.y - before > 1.3
    )
      assert.fail(
        JSON.stringify({ seed, route, tick, mask, yaw, before, surface, p }),
      )
  }
  casts += p.casts
}
console.log({
  seed,
  routes,
  ticks: routes * ticksPerRoute,
  casts,
  stopsMade,
  launches,
})

// In streamed districts, geometry order and wire rounding must not change
// the usable target. Check misses as well as successful surface casts.
const regionRandom = dice(8589)
for (const [name, x, z] of stops.slice(4)) {
  const tiles = nearby(x, z, 216).map((t) => {
    const b = readFileSync(
      new URL('../public/nyc/' + t.key + '.bin', import.meta.url),
    )
    return readRegion(t, b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
  })
  const mounted = tiles.map(mountRegion)
  const cases = []
  for (let i = 0; i < 250; i++) {
    const u = x + regionRandom() * 300 - 150,
      v = z + regionRandom() * 300 - 150
    const p = { x: u, z: v, y: floor(u, v) + regionRandom() * 15, k: i % 3 }
    const yaw = regionRandom() * 6.28
    cases.push({ p, yaw, anchor: chooseAnchor(p, yaw) })
  }
  for (const remove of mounted) remove()
  const reversed = tiles.reverse().map(mountRegion)
  let hits = 0
  for (const { p, yaw, anchor } of cases) {
    assert.deepEqual(chooseAnchor(p, yaw), anchor)
    if (!anchor) continue
    hits++
    assert.ok(
      clear(p, {
        x: Math.fround(anchor.x),
        y: Math.fround(anchor.y),
        z: Math.fround(anchor.z),
      }),
    )
  }
  for (const remove of reversed) remove()
  console.log({ name, verified: cases.length, hits })
}
