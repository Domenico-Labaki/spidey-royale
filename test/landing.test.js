import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arena, integrate } from '../src/sim.js'
import { predictLanding } from '../src/landing.js'
import { buttons as key } from '../src/fighters.js'
import { start, lot, dice } from '../src/island.js'

const solo = (k = 0) => new Arena([{ name: 'Rider', k }], 'roam', 421).actors[0]
function launch(p, mask, yaw) {
  integrate(p, { mask, yaw, tap: p.charge ? 0 : key.Shift, release: key.Shift })
  for (let i = 0; i < 104 && !p.ground && !p.wall && !p.swimming; i++)
    integrate(p, { mask, yaw })
  return { x: p.x, y: p.y, z: p.z }
}
test('the roof marker samples Jump release for every fighter without advancing live state', () => {
  for (const k of [0, 1, 2, 3]) {
    const p = solo(k)
    assert.equal(predictLanding(p, 0), null)
    Object.assign(p, {
      y: start.h + 6,
      vy: -6,
      ground: false,
      vx: 1,
      held: key.A,
      gliding: k === 3,
    })
    const before = structuredClone(p)
    const predicted = predictLanding(p, 0)
    assert.deepEqual(p, before)
    assert.ok(predicted && predicted.x < p.x)
    assert.deepEqual(launch(p, key.A, 0), predicted)
    assert.equal(p.y, start.h)
    for (const state of ['wall', 'swimming', 'trip', 'stun'])
      assert.equal(
        predictLanding({ ...p, y: p.y + 6, ground: false, [state]: true }, 0),
        null,
      )
  }
})

test('seeded two-roof drill alternates 10 approaches per target, no ledge saves or preview steering', (t) => {
  const random = dice(421)
  const roofs = [
    { x: -62.6, h: 41, release: 33, yaw: -0.31 },
    { x: -57, h: 46, release: 43, yaw: 0.1 },
  ]
  const counts = [0, 0],
    saves = [0, 0]
  for (let i = 0; i < 20; i++) {
    const k = i % 2,
      goal = roofs[k]
    const p = solo(),
      hidden = solo()
    const launchTick = goal.release + Math.floor(random() * 3) - 1
    const yaw = goal.yaw + (random() - 0.5) * 0.08
    for (let j = 0; j < launchTick; j++) {
      const input = { mask: key.W | (j === 0 ? key.Space : 0), yaw: 0 }
      integrate(p, input)
      integrate(hidden, input)
      if (j % 2 === 0) predictLanding(p, 0)
    }
    assert.ok(p.rope)
    const marker = predictLanding(p, yaw)
    const actual = launch(p, key.W, yaw)
    assert.deepEqual(launch(hidden, key.W, yaw), actual)
    assert.deepEqual(p, hidden)
    if (p.ledge) saves[k]++
    if (!p.ground || p.y !== goal.h || lot(p.x, p.z)?.x !== goal.x) continue
    assert.deepEqual(marker, actual)
    for (let j = 0; j < 10; j++) integrate(p, { mask: 0, yaw })
    if (p.ground && p.y === goal.h) counts[k]++
  }
  for (const k of [0, 1]) {
    t.diagnostic(
      'Roof ' +
        roofs[k].h +
        ' • ' +
        counts[k] +
        '/10 clean scripted landings • ' +
        saves[k] +
        ' ledge saves',
    )
    assert.ok(counts[k] >= 8)
  }
})

test('a charged release predicts the correct touchdown and the player can run off it', () => {
  const p = solo()
  for (let f = 0; f < 40; f++)
    integrate(p, {
      mask: key.W | (f === 0 ? key.Space : 0) | (f >= 32 ? key.Shift : 0),
      yaw: 0,
    })
  assert.ok(p.charge > 0 && p.rope)
  const before = structuredClone(p)
  const marker = predictLanding(p, 0)
  assert.deepEqual(p, before)
  assert.equal(marker?.y, 46)
  assert.deepEqual(launch(p, key.W, 0), marker)
  for (let i = 0; i < 30; i++) integrate(p, { mask: key.W, yaw: 0 })
  assert.ok(p.y < marker.y)
})
