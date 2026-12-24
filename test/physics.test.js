import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arena, dt, integrate } from '../src/sim.js'
import { buttons, heroes } from '../src/fighters.js'
import { cameraKeys, keyboard } from '../src/controls.js'
import {
  start,
  floor,
  land,
  battery,
  torch,
  mountRegion,
} from '../src/island.js'

const solo = (k = 0) => new Arena([{ name: 'Rider', k }], 'roam').actors[0]
const flight = buttons.Space | buttons.W
const climb = buttons.Climb | buttons.W

test('the camera can orbit a stationary fighter, then WASD strafes without turning it', () => {
  const look = cameraKeys(),
    keys = keyboard(),
    a = solo()
  look.down('ArrowRight')
  look.down('ArrowUp')
  let yaw = 0,
    pitch = 0
  for (let i = 0; i < 12; i++) {
    const step = look.step(dt)
    yaw += step.yaw
    pitch += step.pitch
    integrate(a, { yaw, mask: keys.mask() })
  }
  assert.ok(yaw > 0.5 && pitch < 0)
  assert.equal(a.x, start.x)
  assert.equal(a.z, start.z)
  assert.equal(a.yaw, 0)
  look.up('ArrowRight')
  look.up('ArrowUp')
  keys.down('KeyD')
  for (let i = 0; i < 9; i++) {
    assert.equal(look.step(dt), null)
    integrate(a, { yaw, mask: keys.mask() })
  }
  assert.ok(a.x > start.x && a.z > start.z)
  look.down('ArrowDown')
  look.up('ArrowDown')
  assert.ok(look.step(dt).pitch > 0)
  assert.equal(look.step(dt), null)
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
    assert.ok(-a.vz >= 7 && -a.vz <= 9)
    const b = solo(k)
    let drop = false,
      rise = false
    for (let i = 0; i < 55; i++) {
      integrate(b, { mask: flight, yaw: 0 })
      assert.ok(Math.hypot(b.vx, b.vz) <= (k === 3 ? 17.501 : 21.501))
      if (b.vy < 0) drop = true
      if (drop && b.vy > 0) rise = true
      assert.ok(!b.wall && !b.climbing)
    }
    assert.ok(start.z - b.z > 23 && b.y > start.h - 8)
    if (k !== 3) assert.ok(rise && b.rope)
    assert.ok(k === 3 ? b.gliding : b.casts === 1)
  }
})

test('a wall cuts a swing or glide even with travel held, then permits an explicit climb', () => {
  for (const [k] of heroes.entries()) {
    const a = solo(k)
    Object.assign(a, {
      z: start.b + 0.8,
      y: 25,
      held: flight,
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
  return g
}
test('ground attacks keep the fighter supported through preparation and impact', () => {
  for (const [k] of heroes.entries())
    for (const tap of [buttons.M, buttons.N]) {
      const g = duel(k),
        [a, b] = g.actors
      const hp = b.hp
      g.step([{ mask: 0, tap, yaw: 0 }])
      assert.equal(b.hp, hp)
      for (let frame = 0; frame < 15; frame++) {
        assert.ok(a.ground && a.vy === 0 && a.y === start.h)
        g.step()
      }
      assert.ok(b.hp < hp)
    }
})
test('a grounded launch requires an explicit Jump to follow the target', () => {
  for (const [k] of heroes.entries()) {
    const g = duel(k),
      [a, b] = g.actors
    g.step([{ mask: 0, tap: buttons.M, yaw: 0 }])
    for (let t = 0; t < 12 && a.lock; t++) g.step()
    g.step([{ mask: 0, tap: buttons.N, yaw: 0 }])
    for (let t = 0; t < 12 && b.ground; t++) g.step()
    assert.ok(!b.ground && a.ground)
    g.step([{ mask: 0, tap: buttons.Shift, yaw: 0 }])
    assert.ok(!a.ground && a.vy > 0 && a.pursuit)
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
      for (let i = 0; i < interval * 6 + 20; i++) {
        const tap = i % interval === 0 && bandit.hp ? buttons.M : 0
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

test('aiming the camera alone never steers an idle or cruising fighter in the live arena', () => {
  for (const [k, mask] of [
    [0, 0],
    [0, 16],
    [3, 16],
  ]) {
    const a = new Arena([{ name: 'Pilot', k }], 'roam')
    const b = new Arena([{ name: 'Pilot', k }], 'roam')
    for (let i = 0; i < 32; i++) {
      a.step([{ mask, yaw: i > 10 ? Math.PI / 2 : 0 }])
      b.step([{ mask, yaw: 0 }])
    }
    for (const key of ['x', 'y', 'z', 'yaw'])
      assert.equal(a.actors[0][key], b.actors[0][key])
  }
})

const coord = ({ x, y, z }) => ({ x, y, z })
test('Space release stays attached, tap transfers on captured aim and hold brakes without changing lines', () => {
  for (let k = 0; k < 3; k++) {
    const p = solo(k)
    integrate(p, { mask: flight, yaw: 0 })
    const first = coord(p.rope)
    for (let i = 0; i < 6; i++) integrate(p, { mask: buttons.W, yaw: 0 })
    assert.deepEqual(coord(p.rope), first)
    integrate(p, { mask: flight, yaw: 0 })
    const other = coord(p.pending)
    assert.notDeepEqual(other, first)
    integrate(p, { mask: 0, yaw: Math.PI })
    assert.deepEqual(coord(p.rope), other)
    assert.equal(p.casts, 2)
    for (let i = 0; i < 6; i++) integrate(p, { mask: flight, yaw: 0 })
    assert.ok(p.braking && p.secondary)
    assert.deepEqual(coord(p.rope), other)
    integrate(p, { mask: 0, yaw: 0 })
    assert.ok(!p.braking && !p.secondary)
    assert.deepEqual(coord(p.rope), other)
  }
})
test('jump release cancels pending transfer and a new tap wins over a held dive', () => {
  for (const [k] of heroes.entries()) {
    const p = solo(k)
    integrate(p, { mask: flight, yaw: 0 })
    for (let j = 0; j < 19; j++) integrate(p, { mask: buttons.W, yaw: 0 })
    integrate(p, { mask: flight, yaw: 0 })
    assert.ok(p.travelTicks)
    integrate(p, { mask: buttons.Shift | flight, yaw: 0 })
    assert.equal(p.travelTicks, 0)
    for (let i = 0; i < 3; i++) integrate(p, { mask: buttons.Ctrl, yaw: 0 })
    assert.ok(!p.rope && !p.gliding && p.diving && p.vy < 0)
    integrate(p, { mask: buttons.Ctrl | buttons.Space, yaw: 0 })
    assert.equal(p.casts, 2)
    assert.ok(!p.diving && (p.gliding || p.rope) && p.vy > -5)
    integrate(p, { mask: buttons.Ctrl, yaw: 0 })
    assert.equal(p.diving, false)
  }
})
test('cancelled charge never jumps on blur or resumed held keys', () => {
  const p = solo()
  for (let tick = 0; tick < 25; tick++) integrate(p, { mask: buttons.Shift })
  assert.equal(p.charge, 1)
  integrate(p, { cancel: true, mask: 0, release: buttons.Shift })
  assert.equal(p.charge, 0)
  integrate(p, { mask: buttons.Shift | buttons.Space, tap: 0 })
  integrate(p, { mask: 0 })
  assert.equal(p.casts, 0)
  assert.equal(p.y, start.h)
})
test('intentional edge capture locks hands to the lip, then vault, drop or ignore', () => {
  const falling = () => {
    const p = solo()
    Object.assign(p, {
      z: start.b + 0.43,
      ground: false,
      y: start.h - 0.32,
      vy: -4,
    })
    return p
  }
  const p = falling()
  integrate(p, { mask: buttons.W, yaw: 0 })
  assert.ok(p.ledge && p.wall && !p.climbing)
  const spot = coord(p)
  for (let i = 0; i < 10; i++) integrate(p, { mask: 0, yaw: i * 0.42 })
  assert.deepEqual(coord(p), spot)
  integrate(p, { mask: 0, yaw: 0.25, tap: buttons.Shift })
  assert.ok(p.ground && !p.wall && !p.ledge && p.y === start.h)
  for (const mask of [0, buttons.A, buttons.S]) {
    const q = falling()
    integrate(q, { mask, yaw: 0 })
    assert.ok(!q.ledge && q.vy < 0)
  }
  const q = falling()
  integrate(q, { mask: buttons.W, yaw: 0 })
  integrate(q, { mask: buttons.S, yaw: 0 })
  integrate(q, { mask: buttons.W, yaw: 0 })
  assert.ok(!q.ledge && !q.climbing)
})
test('manual wall sprint ends on a ledge and requires a vault', () => {
  const p = solo()
  Object.assign(p, { z: start.b + 0.3, ground: false, y: start.h - 3 })
  integrate(p, { mask: climb | buttons.Sprint, yaw: 0 })
  assert.ok(p.wallRun && p.climbing)
  for (let n = 0; n < 14; n++)
    integrate(p, { mask: climb | buttons.Sprint, yaw: 0 })
  assert.ok(p.ledge && !p.ground)
  integrate(p, { mask: 0, tap: buttons.Shift, yaw: 0 })
  assert.equal(p.y, start.h)
  assert.ok(p.ground)
})
test('fast oblique motion slides along a thin wall without climbing, tunneling or adding height', () => {
  const p = solo()
  Object.assign(p, { x: 4400, z: 4100, y: 25, vx: 11, vz: -25, ground: false })
  const remove = mountRegion({
    buildings: [
      {
        x: 4400,
        z: 4099.4,
        h: 40,
        l: 4390,
        t: 4099.39,
        r: 4410,
        b: 4099.41,
        p: [4390, 4099.39, 4410, 4099.39, 4410, 4099.41, 4390, 4099.41],
      },
    ],
  })
  try {
    integrate(p, { mask: buttons.W, yaw: 0 })
    assert.ok(p.wall && !p.climbing && p.y < 25 && p.x > 4400 && p.z > 4099.41)
  } finally {
    remove()
  }
})
test('water ends traversal and allows diving and surfacing', () => {
  const p = solo()
  Object.assign(p, { x: -580, z: 1630, y: 1, ground: false, vy: -7 })
  assert.ok(!land(p.x, p.z))
  for (let i = 0; i < 20; i++) integrate(p, { mask: 0 })
  assert.ok(p.swimming)
  const level = p.y
  for (let i = 0; i < 15; i++) integrate(p, { mask: buttons.Ctrl })
  assert.ok(p.diving && p.y < level - 1)
  for (let i = 0; i < 25; i++) integrate(p, { mask: 0 })
  assert.ok(p.swimming && !p.diving && p.y === level)
})
test('transport clears movement and takes exactly six seconds per crossing', () => {
  const p = solo()
  integrate(p, { mask: flight, yaw: 0 })
  assert.ok(p.rope)
  for (const direction of [1, -1]) {
    p.trip = direction
    p.ferry = 0
    for (let i = 0; i < 179; i++) integrate(p, { mask: flight, yaw: 0 })
    assert.equal(p.trip, direction)
    assert.ok(!p.rope && !p.charge && !p.ledge)
    integrate(p, { mask: 0 })
    assert.equal(p.trip, 0)
    assert.deepEqual(coord(p), coord(direction > 0 ? torch : battery))
  }
})

test('glider boost, braking, and charged remounts draw from a single airborne lift budget', () => {
  const p = solo(3)
  Object.assign(p, { x: 3900, z: 7200, y: 60, ground: false, vy: -20 })
  const powered = buttons.W | buttons.Sprint
  integrate(p, { mask: powered | buttons.Space, yaw: 0 })
  for (let i = 0; i < 20; i++)
    integrate(p, { mask: powered | buttons.Shift, yaw: 0 })
  const prior = p.lift
  integrate(p, { mask: powered, yaw: 0 })
  const after = p.lift
  assert.ok(after < prior && !p.gliding)
  integrate(p, { mask: powered | buttons.Space, yaw: 0 })
  assert.ok(p.lift < after && p.gliding)
  integrate(p, { mask: powered, yaw: 0 })
  for (let i = 0; i < 10; i++) integrate(p, { mask: flight, yaw: 0 })
  assert.ok(p.braking && p.lift < after - 6)
  for (let i = 0; i < 160; i++) integrate(p, { mask: powered, yaw: 0 })
  assert.equal(p.lift, 0)
  const y = p.y
  for (let i = 0; i < 8; i++) {
    for (let t = 0; t < 20; t++)
      integrate(p, { mask: powered | buttons.Shift, yaw: 0 })
    integrate(p, { mask: powered, yaw: 0 })
    integrate(p, { mask: powered | buttons.Space, yaw: 0 })
  }
  assert.ok(p.y < y && p.lift === 0 && p.gliding)
})

test('reverse steering slows the approach without swapping lines, while a coast preserves its heading', () => {
  for (const [k] of heroes.entries()) {
    const p = solo(k)
    for (let i = 0; i < 14; i++)
      integrate(p, { mask: i ? buttons.W : flight, yaw: 0 })
    const before = Math.hypot(p.vx, p.vz)
    const anchor = p.rope && coord(p.rope)
    for (let i = 0; i < 11; i++) integrate(p, { mask: buttons.S, yaw: 0 })
    assert.ok(Math.hypot(p.vx, p.vz) < before * 0.75)
    assert.ok(p.vz < 0)
    if (anchor) assert.deepEqual(coord(p.rope), anchor)
  }
})

test('the constraint lets a slack line fall freely and a taut one removes outward velocity', () => {
  const slack = solo(),
    taut = solo()
  for (const p of [slack, taut]) {
    p.ground = false
    p.y = 120
    p.vy = -6
    p.rope = {
      x: p.x,
      y: p.y + 20,
      z: p.z,
      len: p === slack ? 40 : 20,
      age: 0.8,
    }
    integrate(p, { mask: buttons.S, yaw: 0 })
  }
  assert.ok(Math.abs(slack.vy + 7.6) < 1e-6)
  assert.ok(Math.abs(taut.vy) < 1e-6)
  assert.equal(taut.y, 120)
})
