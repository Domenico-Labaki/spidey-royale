import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { floor, mountRegion, castReach, blocks } from '../src/island.js'
import { nearby, readRegion } from '../src/regions.js'
import { buttons, banditHealth } from '../src/fighters.js'
import { initialMotion, integrate } from '../src/motion.js'
import { Arena } from '../src/sim.js'

// Actual street centerlines. Start with forward momentum and recast four
// times, leaving a four-tick free-flight gap. No teleports between casts.
for (const [name, x, z, yaw] of [
  ['Harlem', -398.85, -1222.4, -0.0624],
  ['Greenpoint', 683.975, 381.025, -0.3679],
  ['Queens Village', 3945.6285, -1424.5714, 1.9571],
  ['Melrose', 223.075, -1889.075, -0.1902],
  ['Port Richmond', -900.53, 3786.6399, 2.4715],
  ['New Dorp', 115.2, 4579.5, 1.6805],
  ['Tottenville', -1301.955, 6900.4898, -0.4157],
])
  test('Four airborne swings down a street in ' + name, () => {
    const drop = nearby(x, z, castReach + 120).map((t) => {
      const data = readFileSync(
        new URL('../public/nyc/' + t.key + '.bin', import.meta.url),
      )
      return mountRegion(readRegion(t, Uint8Array.from(data).buffer))
    })
    try {
      assert.equal(floor(x, z, 0.26), 0)
      for (const k of [0, 1, 2])
        for (const y of [10, 18]) {
          const p = {
            ...initialMotion(),
            k,
            x,
            y,
            z,
            yaw,
            ground: false,
            hp: 200,
            grip: -1,
            grippedBy: -1,
            vx: 12 * Math.sin(yaw),
            vz: -12 * Math.cos(yaw),
          }
          for (let i = 0; i < 4; i++) {
            let anchor
            for (let t = 0; t < 24; t++) {
              integrate(p, {
                mask: buttons.W | (t < 20 ? buttons.Space : 0),
                yaw,
              })
              if (t === 0) {
                anchor = p.pending
                assert.ok(anchor && anchor.y > p.y)
              }
              if (t === 5) {
                assert.equal(p.rope?.x, anchor.x)
                assert.equal(p.rope?.z, anchor.z)
                assert.equal(p.rope?.y, anchor.y)
              }
              if (t === 23) assert.equal(p.rope, null)
              assert.ok(!p.ground && !p.wall && p.y > 0)
            }
          }
          assert.ok(Math.hypot(p.x - x, p.z - z) > 36)
        }
    } finally {
      drop.forEach((f) => f())
    }
  })
test('Surveyed landmark towers retain their positions and roof elevations', () => {
  for (const [label, x, z, h] of [
    ['Empire State', -22.8, 133, 200],
    ['Chrysler', 103.3, -20.5, 153],
    ['One World Trade', -46.8, 1092.4, 228],
    ['Grand Central', 61.4, -26.8, 24],
  ]) {
    const b = blocks.find((b) => b.landmark === label)
    assert.deepEqual([b.x, b.z, b.h], [x, z, h])
  }
})
test('Neutral recruits allow the opening swing but respond immediately if attacked', () => {
  const g = new Arena(
    [
      { k: 0, name: 'One' },
      { k: 1, name: 'Two' },
    ],
    'royale',
    421,
    false,
  )
  const [p, , b] = g.actors
  assert.equal(b.hp, banditHealth)
  assert.equal(g.ai(b).mask, 0)
  g.hurt(p, b, 1)
  assert.ok(g.ai(b).mask & buttons.W)
  b.hp = banditHealth
  g.tick = 91
  assert.ok(g.ai(b).mask & buttons.W)
})
