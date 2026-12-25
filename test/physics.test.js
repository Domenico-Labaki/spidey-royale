import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  brakeDuration,
  bombDuration,
  zipDuration,
  zipCooldown,
  lineGuide,
} from '../src/motion.js'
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

test('a wall preserves a held swing or glide, routes a blocked line and leaves climbing manual', () => {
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
    const hook = a.rope && coord(a.rope)
    for (let i = 0; i < 40; i++) {
      integrate(a, { mask: flight, yaw: 0 })
      assert.ok(a.wall && !a.climbing && !a.ledge && !a.retractTicks)
      assert.ok(a.z > start.b && a.y > floor(a.x, a.z) && a.y < 26.1)
      if (k === 3) assert.ok(a.gliding)
      else {
        assert.deepEqual(coord(a.rope), hook)
        const guide = lineGuide(a, a.rope)
        assert.ok(Math.abs(guide.z - start.b) < 0.001)
      }
    }
    assert.ok(a.vy <= 0)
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
function frames(p, mask, count = 1, yaw = 0) {
  for (let i = 0; i < count; i++) integrate(p, { mask, yaw })
}
test('hold casts with delay, release retracts immediately, recast waits with a frozen target', () => {
  for (let k = 0; k < 4; k++) {
    const p = solo(k)
    for (let i = 1; i <= 4; i++) {
      frames(p, flight)
      assert.equal(p.travelTicks, i)
      assert.ok(!p.rope && !p.gliding)
    }
    const first = p.pending
    frames(p, flight)
    if (k !== 3) assert.deepEqual(coord(p.rope), first)
    else assert.ok(p.gliding)
    frames(p, buttons.W)
    assert.ok(!p.rope && !p.gliding)
    assert.equal(p.retractTicks, 3)
    frames(p, flight)
    assert.equal(p.retractTicks, 2)
    assert.equal(p.travelTicks, 0)
    assert.ok(p.castQueued)
    const other = p.pending
    frames(p, buttons.Space, 5, 0.7)
    assert.equal(p.travelTicks, 4)
    frames(p, buttons.Space, 1, 0.7)
    assert.equal(p.casts, 2)
    if (k !== 3) assert.deepEqual(coord(p.rope), other)
    else assert.ok(p.gliding)
  }
})
test('releasing before latch retracts only the cast fraction and cannot generate a takeoff', () => {
  for (let count = 1; count <= 4; count++) {
    const p = solo()
    frames(p, buttons.Space, count)
    frames(p, 0)
    assert.equal(p.retract.fraction, count / 5)
    assert.equal(p.casts, 0)
    assert.equal(p.y, start.h)
    assert.ok(p.ground)
  }
})
test('a fresh hold arrests a dive without needing to release the dive input', () => {
  for (const [k] of heroes.entries()) {
    const p = solo(k)
    frames(p, flight, 24)
    frames(p, buttons.Ctrl, 3)
    assert.ok(!p.rope && !p.gliding && p.diving && p.vy < 0)
    frames(p, buttons.Ctrl | buttons.Space, 5)
    assert.equal(p.casts, 2)
    assert.ok(!p.diving && (p.gliding || p.rope) && p.vy > -5)
  }
})
test('Shift launches immediately, hold affects height and cancel cannot invent a jump', () => {
  const short = solo(),
    long = solo()
  frames(short, buttons.Shift)
  frames(long, buttons.Shift)
  assert.ok(!short.ground && short.vy > 0)
  frames(short, 0, 10)
  frames(long, buttons.Shift, 10)
  assert.ok(long.y > short.y + 0.6)
  const p = solo()
  frames(p, flight, 3)
  integrate(p, { cancel: true, mask: 0 })
  integrate(p, { mask: buttons.Shift | buttons.Space, tap: 0 })
  frames(p, 0)
  assert.equal(p.casts, 0)
  assert.equal(p.y, start.h)
})
test('a committed directional zip uses the press heading for every facing and both button orders', () => {
  const { W, A, S, D, Space, Shift } = buttons
  for (const k of [0, 1, 2, 3])
    for (const [mask, angle] of [
      [0, 0],
      [W, 0],
      [A, -2],
      [D, 2],
      [S, 4],
      [W | A, -1],
      [W | D, 1],
      [S | A, -3],
      [S | D, 3],
    ])
      for (const first of [Shift, Space]) {
        const p = solo(k),
          yaw = 0.32
        frames(p, first | mask, 1, yaw)
        frames(p, Shift | Space | mask, 1, yaw)
        assert.ok(p.zipPending)
        for (let i = 0; i < 9 && !p.zipTicks; i++) frames(p, 0, 1, -1)
        assert.equal(p.zipTicks, zipDuration)
        const heading = yaw + (Math.PI * angle) / 4
        const along = () => p.vx * Math.sin(heading) - p.vz * Math.cos(heading)
        const firstSpeed = along()
        assert.ok(firstSpeed > 10)
        assert.ok(p.vy > 0 && p.vy < 12)
        frames(p, 0, 5, -1)
        assert.ok(along() >= 24 && along() > firstSpeed + 6)
        assert.ok(
          Math.abs(p.vx * Math.cos(heading) + p.vz * Math.sin(heading)) <
            0.11 * along(),
        )
        assert.ok(p.y > start.h && p.y < start.h + 2.1)
        assert.equal(p.casts, 1)
        frames(p, Shift | Space, 18)
        assert.equal(p.casts, 1)
      }
})
test('a tap in empty air can zip but repeated zips cannot gain altitude', () => {
  const p = solo()
  Object.assign(p, { x: 3500, y: 310, z: 7200, ground: false })
  for (let n = 0; n < 6; n++) {
    integrate(p, {
      mask: 0,
      tap: buttons.Space | buttons.Shift,
      release: buttons.Space | buttons.Shift,
      yaw: 0,
    })
    assert.ok(!p.pending && p.zipPending)
    frames(p, 0, 27)
  }
  assert.equal(p.casts, 6)
  assert.ok(p.y < 310)
})
test('steering into a reachable lip goes straight onto the roof without a jump input', () => {
  const falling = (k = 0) =>
    Object.assign(solo(k), {
      z: start.b + 0.43,
      ground: false,
      y: start.h - 0.32,
      vy: -4,
    })
  for (let k = 0; k < 4; k++) {
    for (const mask of [0, buttons.W]) {
      const p = falling(k)
      integrate(p, { mask: buttons.W, yaw: 0 })
      assert.ok(p.ledge && p.wall && !p.climbing)
      assert.ok(
        p.y > start.h - 0.6,
        'a shallow catch does not drop back to a full hang',
      )
      integrate(p, { mask, yaw: 0.25 })
      assert.ok(p.ground && !p.wall && !p.ledge && p.y === start.h)
      assert.ok(p.z < start.b && p.vy === 0 && !p.jumpTicks)
      assert.equal(floor(p.x, p.z), start.h)
    }
  }
  for (const mask of [0, buttons.A, buttons.S]) {
    const q = falling()
    integrate(q, { mask, yaw: 0 })
    assert.ok(!q.ledge && q.vy < 0)
  }
  const q = falling()
  integrate(q, { mask: buttons.W, yaw: 0 })
  integrate(q, { mask: buttons.S | buttons.Space, yaw: 0 })
  integrate(q, { mask: buttons.W, yaw: 0 })
  assert.ok(!q.ledge && !q.climbing && !q.ground)
})
test('climb and wall sprint carry all four fighters onto the roof while moving forward', () => {
  for (let k = 0; k < 4; k++)
    for (const mask of [climb, climb | buttons.Sprint]) {
      const p = Object.assign(solo(k), {
        z: start.b + 0.3,
        ground: false,
        y: start.h - 3,
      })
      integrate(p, { mask, yaw: 0 })
      assert.ok(p.climbing)
      assert.equal(p.wallRun, !!(mask & buttons.Sprint))
      for (let n = 0; n < 20 && !p.ground; n++) integrate(p, { mask, yaw: 0 })
      assert.ok(p.ground && !p.wall && !p.climbing && !p.ledge)
      assert.equal(p.y, start.h)
      const z = p.z
      frames(p, mask, 4)
      assert.ok(p.z < z && p.ground && p.y === start.h)
    }
})
test('a blocked step across a thin parapet does not trap the fighter on its edge', () => {
  const q = Object.assign(solo(), {
    x: 4400,
    z: 4100.35,
    y: 39.5,
    vy: -3,
    ground: false,
  })
  const remove = mountRegion({
    buildings: [
      {
        x: 4400,
        z: 4099.9,
        h: 40,
        l: 4390,
        t: 4099.8,
        r: 4410,
        b: 4100,
        p: [4390, 4099.8, 4410, 4099.8, 4410, 4100, 4390, 4100],
      },
    ],
  })
  try {
    frames(q, buttons.W, 8)
    assert.ok(!q.ledge && !q.ground && q.y < 39 && q.z > 4100)
  } finally {
    remove()
  }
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
  frames(p, flight, 5)
  assert.ok(p.rope)
  for (const direction of [1, -1]) {
    p.trip = direction
    p.ferry = 0
    for (let i = 0; i < 179; i++) integrate(p, { mask: flight, yaw: 0 })
    assert.equal(p.trip, direction)
    assert.ok(!p.rope && !p.travelTicks && !p.ledge)
    integrate(p, { mask: 0 })
    assert.equal(p.trip, 0)
    assert.deepEqual(coord(p), coord(direction > 0 ? torch : battery))
  }
})

test('glider boost and braking draw from the same lift budget through remounts', () => {
  const p = solo(3)
  Object.assign(p, { x: 3900, z: 7200, y: 60, ground: false, vy: -20 })
  frames(p, flight | buttons.Sprint, 30)
  const before = p.lift
  frames(p, 0)
  assert.ok(!p.gliding)
  integrate(p, {
    mask: buttons.Space,
    tap: buttons.Space | buttons.Brake,
    yaw: 0,
  })
  frames(p, buttons.Space, 12)
  assert.ok(p.braking && p.lift < before)
  frames(p, flight | buttons.Sprint, 180)
  assert.equal(p.lift, 0)
  const y = p.y
  frames(p, flight | buttons.Sprint, 30)
  assert.ok(p.y < y)
})
test('S steers back without a brake, a second line or an anchor change', () => {
  for (const [k] of heroes.entries()) {
    const p = solo(k)
    for (let i = 0; i < 14; i++) integrate(p, { mask: flight, yaw: 0 })
    const before = Math.hypot(p.vx, p.vz)
    const anchor = p.rope && coord(p.rope)
    for (let i = 0; i < 11; i++)
      integrate(p, { mask: buttons.S | buttons.Space, yaw: 0 })
    assert.ok(!p.braking && !p.brace && !p.brakeTicks)
    assert.ok(p.vz > -before && p.vz < 0)
    if (k === 3) assert.ok(Math.abs(p.yaw) > 0.8)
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
    integrate(p, { mask: buttons.Space, yaw: 0 })
  }
  assert.ok(Math.abs(slack.vy + 7.6) < 1e-6)
  assert.ok(Math.abs(taut.vy) < 1e-6)
  assert.equal(taut.y, 120)
})

test('a fresh Space hold during a zip waits through retrieval then casts with the sampled heading', () => {
  for (const [k] of heroes.entries()) {
    const p = solo(k)
    integrate(p, {
      mask: 0,
      tap: buttons.Space | buttons.Shift,
      release: buttons.Space | buttons.Shift,
      yaw: 0,
    })
    frames(p, 0, 4)
    assert.equal(p.zipTicks, zipDuration)
    frames(p, buttons.Space)
    assert.ok(!p.zipTicks && p.castQueued && p.retractTicks === 3)
    const target = p.pending
    frames(p, buttons.Space, 7, Math.PI)
    assert.equal(p.casts, 2)
    if (k !== 3) assert.deepEqual(coord(p.rope), target)
    else assert.ok(p.gliding)
  }
})

test('a committed zip accelerates, carries momentum on release and accepts the next cast during recovery', () => {
  for (const [k] of heroes.entries()) {
    const p = solo(k)
    Object.assign(p, { x: 3500, y: 310, z: 7200, ground: false, vy: -40 })
    const chord = {
      mask: 0,
      tap: buttons.Shift | buttons.Space,
      release: buttons.Shift | buttons.Space,
      yaw: 0,
    }
    integrate(p, chord)
    assert.ok(p.zipPending && !p.zipTicks)
    frames(p, 0, 4)
    const launch = -p.vz
    frames(p, 0, 5)
    const peak = -p.vz
    frames(p, 0, zipDuration - 6)
    assert.ok(peak > launch && -p.vz < peak && -p.vz >= 16)
    assert.ok(7200 - p.z > 9 && 7200 - p.z < 14)
    frames(p, 0)
    assert.ok(!p.zipTicks && p.retractTicks && -p.vz > 15)
    frames(p, 0, zipCooldown - zipDuration - 5)
    integrate(p, chord)
    assert.ok(p.zipPending && p.zipCooldown === 4)
    frames(p, 0, 4)
    assert.equal(p.casts, 2)
    assert.equal(p.zipTicks, zipDuration)
  }
})

test('a head-on zip never tunnels through the wall or drops the active burst', () => {
  for (let k = 0; k < 4; k++) {
    const p = solo(k)
    Object.assign(p, { z: start.b + 0.55, y: 25, ground: false })
    frames(p, buttons.Shift | buttons.Space)
    frames(p, 0, 3)
    for (let t = zipDuration; t > 0; t--) {
      frames(p, 0)
      assert.equal(p.zipTicks, t)
      assert.ok(p.wall && !p.climbing && !p.ledge)
      assert.ok(p.z >= start.b + 0.259 && p.y < 27)
    }
  }
})

test('the twin brake and air brake carry momentum through the catch and stop without reversing', () => {
  for (let k = 0; k < 4; k++) {
    const p = solo(k)
    frames(p, flight, 16)
    frames(p, buttons.W)
    integrate(p, {
      mask: buttons.W,
      tap: buttons.Space,
      release: buttons.Space,
      yaw: 0,
    })
    integrate(p, {
      mask: buttons.Space,
      tap: buttons.Space | buttons.Brake,
      yaw: 0,
    })
    for (let n = 0; n < 8 && !p.rope && !p.gliding; n++)
      frames(p, buttons.Space)
    assert.ok(p.braking && (p.rope || p.gliding))
    const startSpeed = Math.hypot(p.vx, p.vz)
    assert.ok(startSpeed > 10)
    const z = p.z
    let velocity = startSpeed
    for (let i = 1; i <= 26; i++) {
      frames(p, buttons.Space)
      const next = Math.hypot(p.vx, p.vz)
      assert.ok(next <= velocity + 0.001 && p.vz <= 0)
      if (i === 7) assert.ok(next > startSpeed * 0.3 && next < startSpeed * 0.8)
      velocity = next
    }
    assert.ok(p.braking && velocity < 0.001 && z - p.z > 2)
    frames(p, 0)
    assert.ok(!p.braking && !p.gliding && !p.rope)
  }
})
test('a falling brake cushions descent instead of erasing downward speed at the press', () => {
  const p = Object.assign(solo(), { ground: false, y: start.h + 9, vy: -26 })
  integrate(p, {
    mask: buttons.Space,
    tap: buttons.Space | buttons.Brake,
    yaw: 0,
  })
  assert.ok(p.braking && p.vy < -20)
  frames(p, buttons.Space, 22)
  assert.ok(
    p.rope && p.brace && p.braking && Math.abs(p.vy) < 0.001 && !p.ground,
  )
})
test('two short taps give a finite balanced stop and retract both strands', () => {
  for (let k = 0; k < 4; k++) {
    const p = solo(k)
    frames(p, flight, 12)
    frames(p, 0)
    const v = Math.hypot(p.vx, p.vz)
    assert.ok(v > 10)
    integrate(p, {
      mask: 0,
      tap: buttons.Space,
      release: buttons.Space,
      yaw: 0,
    })
    integrate(p, {
      mask: 0,
      tap: buttons.Space | buttons.Brake,
      release: buttons.Space,
      yaw: 0,
    })
    assert.ok(p.braking && p.brakeTicks === brakeDuration)
    frames(p, 0, brakeDuration - 1)
    assert.ok(p.braking && Math.hypot(p.vx, p.vz) < 1)
    if (k !== 3) {
      assert.ok(p.rope && p.brace)
      assert.notDeepEqual(coord(p.rope), coord(p.brace))
      assert.ok(Math.abs(p.vy) < 0.1)
    } else assert.ok(p.gliding && !p.brace)
    frames(p, 0)
    assert.ok(!p.braking && !p.rope && !p.brace && !p.gliding)
    if (k !== 3) assert.ok(p.retract && p.retractBrace)
    frames(p, 0, 3)
    assert.ok(!p.retract && !p.retractBrace)
  }
})

test('holding the second tap holds both anchors until release, stun or cancellation', () => {
  for (const end of ['release', 'stun', 'cancel']) {
    const p = solo()
    frames(p, flight, 14)
    frames(p, 0)
    integrate(p, {
      mask: buttons.Space,
      tap: buttons.Space | buttons.Brake,
      yaw: 0,
    })
    frames(p, buttons.Space, 10)
    const right = coord(p.rope),
      left = coord(p.brace)
    frames(p, buttons.Space | buttons.S, 28, Math.PI)
    assert.deepEqual(coord(p.rope), right)
    assert.deepEqual(coord(p.brace), left)
    assert.ok(p.braking && !p.brakeTicks && p.vy === 0)
    if (end === 'stun') p.stun = 0.2
    integrate(p, {
      mask: end === 'release' ? 0 : buttons.Space,
      cancel: end === 'cancel',
      yaw: 0,
    })
    assert.ok(!p.braking && !p.rope && !p.brace && !p.brakeTicks)
    if (end === 'release') assert.ok(p.retract && p.retractBrace)
    else assert.ok(!p.retract && !p.retractBrace)
  }
})

test('under the same falling load, a grapple winches first and the heavy link stretches before rebounding', () => {
  const [web, cat, venom] = [0, 1, 2].map((k) =>
    Object.assign(solo(k), {
      x: 3500,
      z: 7200,
      y: 90,
      vy: -25,
      ground: false,
      held: buttons.Space,
      rope: { x: 3500, z: 7180, y: 110, age: 0, len: Math.sqrt(800) },
    }),
  )
  const stretch = (p) =>
    Math.hypot(p.x - p.rope.x, p.y - p.rope.y, p.z - p.rope.z) - p.rope.len
  for (const p of [web, cat, venom]) frames(p, flight)
  assert.ok(web.vy > 0 && cat.vy > web.vy + 5)
  assert.ok(venom.vy < -10 && stretch(venom) > 0.3)
  assert.ok(stretch(web) < 1e-5 && stretch(cat) < 1e-5)
  let peak = 0
  for (let i = 0; i < 16; i++) {
    frames(venom, flight)
    peak = Math.max(peak, stretch(venom))
  }
  assert.ok(
    venom.vy > 10 && peak > 1 && peak <= 2.001 && stretch(venom) < peak * 0.5,
  )
})

test('a falling glider launches from one tap, and deploying the board keeps its upward momentum', () => {
  for (const hold of [true, false]) {
    const p = Object.assign(solo(3), {
      x: 3500,
      y: 90,
      z: 7200,
      vy: -30,
      ground: false,
    })
    const input = hold ? buttons.Space : 0
    integrate(p, {
      mask: input,
      tap: buttons.Space,
      release: hold ? 0 : buttons.Space,
    })
    assert.ok(p.bombTicks === bombDuration && p.vy > 24)
    frames(p, input, 4)
    assert.equal(p.gliding, hold)
    assert.ok(p.vy > 17 && p.y > 93)
    frames(p, input, 11)
    assert.ok(p.y > 97 && !p.bombTicks)
    frames(p, input, 18)
    assert.ok(p.vy < 0 && !p.bombTicks)
    frames(p, 0)
    frames(p, buttons.Space)
    assert.equal(p.bombTicks, bombDuration)
    assert.ok(p.vy > 24)
  }
})

test('bomb lift never auto-repeats, damages a nearby rival, or fires on a zip, brake, ground or ascent', () => {
  const g = duel(3),
    [p, q] = g.actors
  Object.assign(p, { y: start.h + 2, vy: -20, ground: false })
  g.step([{ mask: buttons.Space }])
  assert.ok(p.bombTicks === bombDuration && p.vy > 24)
  for (let i = 0; i < 40; i++) g.step([{ mask: buttons.Space }])
  assert.ok(!p.bombTicks && p.vy < 0 && p.gliding && q.hp === 200)
  for (const [ground, vy, tap] of [
    [true, 0, 0],
    [false, 8, 0],
    [false, -22, buttons.Shift],
    [false, -22, buttons.Brake],
  ]) {
    const b = Object.assign(solo(3), {
      ground,
      vy,
      y: start.h + (ground ? 0 : 4),
    })
    integrate(b, { mask: buttons.Space, tap: buttons.Space | tap })
    assert.equal(b.bombTicks, 0)
  }
  const b = Object.assign(solo(3), { ground: false, vy: -4, y: start.h + 5 })
  integrate(b, { mask: 0, tap: buttons.Space, release: buttons.Space })
  integrate(b, { mask: buttons.Space, tap: buttons.Space | buttons.Brake })
  assert.ok(b.braking && !b.bombTicks && b.vy <= 0)
  const c = Object.assign(solo(3), { ground: false, vy: -4, y: start.h + 5 })
  frames(c, buttons.Space)
  c.stun = 0.1
  frames(c, buttons.Space)
  assert.ok(!c.bombTicks && !c.gliding && !c.travelTicks)
})
