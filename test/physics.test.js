import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arena, dt, integrate } from '../src/sim.js'
import { buttons, heroes } from '../src/fighters.js'
import { followYaw, keyboard } from '../src/controls.js'
import { start, floor } from '../src/island.js'

const solo = (k = 0) => new Arena([{ name: 'Rider', k }], 'roam').actors[0]
const flight = buttons.Space | buttons.W
const climb = buttons.Climb | buttons.W

test('turn keys steer movement and camera equally for both direction sets', () => {
  const step = (code, held) => {
    const p = solo(),
      key = keyboard()
    key.down(code)
    const mask = key.mask() | held
    const target = { x: p.x - 2, z: p.z + 1, hp: 100 }
    let yaw = 0
    for (let i = 0; i < 9; i++) {
      yaw = followYaw(p, yaw, mask, target, dt)
      integrate(p, { yaw, mask })
    }
    return [yaw, p.x, p.z]
  }
  for (const held of [0, buttons.W, buttons.S, buttons.Space]) {
    for (const [letter, arrow, direction] of [
      ['KeyD', 'ArrowRight', 1],
      ['KeyA', 'ArrowLeft', -1],
    ]) {
      const movement = step(letter, held)
      assert.deepEqual(movement, step(arrow, held))
      assert.ok(
        direction * movement[0] > 0.3 &&
          direction * (movement[1] - start.x) > 0,
      )
    }
  }
})

test('standing still to jump gives a vertical leap and natural gravity takes over above the skyline', () => {
  const a = solo()
  integrate(a, { mask: 0, tap: buttons.Shift, yaw: 0 })
  assert.ok(a.vy > 0 && a.vx === 0 && a.vz === 0)
  let apex = a.y
  for (let i = 0; i < 26; i++) {
    integrate(a, { mask: 0, yaw: 0 })
    apex = Math.max(apex, a.y)
  }
  assert.ok(a.ground && apex - start.h > 2 && apex - start.h < 4)
  for (const mask of [0, buttons.Space]) {
    Object.assign(a, { y: 400, ground: false, vy: 0 })
    for (let i = 0; i < 30; i++) integrate(a, { mask, yaw: 0 })
    assert.ok(a.y < 378 && a.vy <= -45 && !a.rope)
  }
})

test('running, swinging and gliding respect lower speed limits without losing the opening arc', () => {
  for (const [k] of heroes.entries()) {
    const a = solo(k)
    for (let i = 0; i < 11; i++) integrate(a, { mask: buttons.W, yaw: 0 })
    assert.ok(-a.vz > 8 && -a.vz < 13)
    const b = solo(k)
    for (let i = 0; i < 100; i++) {
      integrate(b, { mask: flight, yaw: 0 })
      assert.ok(Math.hypot(b.vx, b.vz) <= 36.001)
      assert.ok(!b.wall && !b.climbing)
    }
    assert.ok(start.z - b.z > 85 && b.y > start.h)
    assert.ok(k === 3 ? b.gliding : b.casts >= 3)
  }
})

test('a wall cuts a swing or glide even with travel held, then permits an explicit climb', () => {
  for (const [k] of heroes.entries()) {
    const a = solo(k)
    Object.assign(a, {
      z: start.b + 0.8,
      y: 25,
      ground: false,
      vy: 10,
      vz: -32,
    })
    if (k === 3) a.gliding = true
    else a.rope = { x: a.x, y: 65, z: start.z - 20, len: 55, age: 0.1 }
    integrate(a, { mask: flight, yaw: 0 })
    assert.ok(a.wall && !a.rope && !a.gliding && !a.climbing)
    assert.ok(
      a.vy <= 0 && a.y <= 25 && a.vx === 0 && a.vz === 0 && a.z > start.b,
    )
    const stop = a.z
    for (let i = 0; i < 40; i++) {
      const y = a.y
      integrate(a, { mask: flight, yaw: 0 })
      assert.ok(a.wall && !a.rope && !a.gliding && !a.climbing)
      assert.ok(a.y <= y && a.z === stop)
    }
    assert.equal(a.y, floor(a.x, a.z))
    for (let i = 0; i < 10; i++) integrate(a, { mask: climb, yaw: 0 })
    assert.ok(a.climbing && a.vy > 0 && a.z > start.b)
    integrate(a, { mask: buttons.W, yaw: 0 })
    assert.equal(a.climbing, false)
  }
})

function duel(k) {
  const g = new Arena(
    [
      { name: 'One', k },
      { name: 'Two', k: 2 },
    ],
    'royale',
    11,
    false,
  )
  g.actors.length = 2
  const [a, b] = g.actors
  Object.assign(b, { x: a.x, y: a.y, z: a.z - 2.4, ground: true })
  a.energy = 100
  return g
}
test('ground strikes, ranged hits and signatures keep both fighters planted', () => {
  for (const [k] of heroes.entries())
    for (const mask of [buttons.Z, buttons.C, buttons.Q]) {
      const g = duel(k),
        [a, b] = g.actors
      const hp = b.hp
      g.step([{ mask, yaw: 0 }])
      assert.ok(b.hp < hp)
      assert.ok(a.ground && b.ground && a.vy === 0 && b.vy === 0)
      for (let i = 0; i < 16; i++) {
        g.step([{ mask: mask === buttons.Z ? mask : 0, yaw: 0 }])
        assert.ok(a.y <= start.h && b.y <= start.h)
      }
    }
})
test('ground attacks do not snap to an airborne target, the launcher deliberately follows up', () => {
  for (const [k] of heroes.entries()) {
    const g = duel(k),
      [a, b] = g.actors
    Object.assign(b, { y: b.y + 1.2, ground: false })
    g.step([{ mask: buttons.Z, yaw: 0 }])
    assert.ok(a.ground && a.y === start.h)
    const launch = duel(k)
    launch.step([{ mask: buttons.X, yaw: 0 }])
    for (const p of launch.actors)
      assert.ok(!p.ground && p.vy > 10 && p.y > start.h)
  }
})

test('tapped strikes at multiplayer cadence leave the starter bandit on the roof to recruit', () => {
  for (const [k] of heroes.entries()) {
    for (const interval of [8, 9, 10, 12]) {
      const g = new Arena(
        [
          { name: 'One', k },
          { name: 'Two', k: 3 },
        ],
        'royale',
        4,
        false,
      )
      const [player, , bandit] = g.actors
      const roof = player.y
      for (let i = 0; i < interval * 4 + 16; i++) {
        const tap = i % interval === 0 && bandit.hp ? buttons.Z : 0
        g.step([{ mask: 0, tap, yaw: 0.45 }])
        assert.equal(player.y, roof)
        assert.equal(bandit.y, roof)
      }
      assert.equal(bandit.downBy, player.id)
      g.step([{ mask: 0, tap: buttons.Use, yaw: 0.45 }])
      assert.equal(bandit.owner, player.id)
      assert.ok(g.events.some((e) => e.type === 'join'))
    }
  }
})
