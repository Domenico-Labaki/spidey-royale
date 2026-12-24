import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arena, integrate } from '../src/sim.js'
import { predictLanding } from '../src/landing.js'
import { buttons } from '../src/fighters.js'
import { start } from '../src/island.js'

test('the roof marker agrees with the eventual touchdown and never advances the live fighter', () => {
  for (const k of [0, 1, 2, 3]) {
    const p = new Arena([{ name: 'Sky', k }], 'roam').actors[0]
    assert.equal(predictLanding(p, 0), null)
    Object.assign(p, {
      y: start.h + 6,
      vy: -6,
      ground: false,
      vx: 1,
      held: buttons.A,
      z: start.z,
      x: start.x,
      gliding: k === 3,
    })
    const before = structuredClone(p)
    const predicted = predictLanding(p, 0)
    assert.deepEqual(p, before)
    assert.ok(predicted && predicted.x < p.x)
    for (let i = 0; i < 78 && !p.ground; i++)
      integrate(p, { mask: buttons.A, yaw: 0 })
    assert.deepEqual(predicted, { x: p.x, y: p.y, z: p.z })
    assert.equal(p.y, start.h)
    assert.equal(
      predictLanding({ ...p, y: p.y + 6, wall: true, ground: false }, 0),
      null,
    )
  }
})

test('a slightly late release of forward still plants both feet on the predicted roof', () => {
  for (const frames of [21, 22, 23, 24, 25, 26, 27]) {
    const a = new Arena([{ name: 'Pilot', k: 0 }], 'roam').actors[0]
    const step = (mask) => integrate(a, { mask, yaw: 0 })
    for (let i = 0; i < frames; i++) step(buttons.Space | buttons.W)
    const preview = predictLanding(a, 0)
    assert.equal(preview?.y, 46)
    for (let i = 0; i < 60 && !a.ground; i++) step(buttons.W)
    assert.deepEqual(preview, { x: a.x, y: a.y, z: a.z })
    for (let i = 0; i < 6; i++) step(buttons.W)
    for (let i = 0; i < 20; i++) step(0)
    assert.ok(a.ground && a.y === preview.y)
    for (let i = 0; i < 25; i++) step(buttons.W)
    assert.ok(a.y < preview.y)
  }
})
