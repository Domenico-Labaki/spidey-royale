import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mapForRooms, loadRadius } from '../server/regions.js'
import { castReach, floor } from '../src/island.js'
import { Arena, integrate } from '../src/sim.js'
import { controls, decode, encode, readControls } from '../src/wire.js'

const users = [
  { name: 'East', k: 0 },
  { name: 'West', k: 2 },
]
const roomWith = (actor) => ({ game: { actors: [actor] } })
function castAcrossSeam() {
  const g = new Arena(users, 'royale', 451, false)
  const client = new Arena(users, 'royale', 451, false)
  const p = g.actors[0]
  Object.assign(p, {
    x: 507,
    z: 1150,
    y: 16,
    ground: false,
    diving: true,
    vy: -9,
  })
  const intent = readControls(
    controls({ seq: 1, mask: 4112, tap: 16, release: 0, yaw: Math.PI / 2 }),
  )
  integrate(p, intent)
  const target = p.pending
  assert.ok(target && target.x > 512)
  for (let i = 0; i < 4; i++)
    integrate(p, { ...intent, tap: 0, yaw: -Math.PI / 2 })
  assert(
    p.rope && p.rope.x > 512,
    'Diving from the west tile must find an east-side roof',
  )
  const packet = encode(g, 0, new Map(), 1)
  decode(packet, client, 0)
  const peer = client.actors[0]
  assert.equal(peer.diving, false)
  assert.equal(peer.rope.x, p.rope.x)
  assert.equal(peer.rope.y, p.rope.y)
  return p.rope
}

test('an actual cross-tile dive selects the same anchor cold, warm, in reversed load order and after another room exits', async () => {
  assert(loadRadius >= castReach + 29 / 3)
  const rooms = new Map(),
    refresh = mapForRooms(rooms, { stream: true })
  const west = roomWith({ hp: 1, x: 507, z: 1150 })
  const east = roomWith({ hp: 1, x: 950, z: 1150 })
  try {
    rooms.set(0, west)
    await refresh()
    const cold = castAcrossSeam()
    await refresh()
    assert.deepEqual(castAcrossSeam(), cold)
    rooms.clear()
    await refresh()
    rooms.set(1, east)
    await refresh()
    rooms.set(0, west)
    await refresh()
    assert.deepEqual(castAcrossSeam(), cold)
    rooms.delete(1)
    await refresh()
    assert.deepEqual(castAcrossSeam(), cold)
  } finally {
    rooms.clear()
    await refresh()
  }
})

test('every occupied traversal point pins collision geometry until release, including pending casts and retractions', async () => {
  const rooms = new Map(),
    refresh = mapForRooms(rooms, { stream: true })
  const p = { hp: 1, x: 0, z: 0 }
  const marker = { x: 540, y: 34, z: 1205 }
  rooms.set(0, roomWith(p))
  try {
    for (const key of [
      'rope',
      'retract',
      'brace',
      'retractBrace',
      'ledge',
      'pending',
    ]) {
      p[key] = marker
      await refresh()
      assert.equal(floor(marker.x, marker.z), marker.y)
      p[key] = null
      await refresh()
      assert.equal(floor(marker.x, marker.z), 0)
    }
    p.rope = marker
    const pending = refresh()
    rooms.clear()
    await refresh()
    await pending
    assert.equal(
      floor(marker.x, marker.z),
      0,
      'late reads cannot remount an abandoned tile',
    )
  } finally {
    rooms.clear()
    await refresh()
  }
})

test('a recorded route produces identical authoritative snapshots on two seeded replays', () => {
  let previous = 0
  const frames = Array.from({ length: 180 }, (_, t) => {
    const mask =
      1 | (t % 39 < 22 ? 16 : 0) | (t % 67 >= 31 && t % 67 < 41 ? 32 : 0)
    const strike = t % 10 === 4 ? 64 : 0
    const tap = (mask & ~previous) | strike
    const release = (previous & ~mask) | strike
    previous = mask
    return controls({
      seq: t + 1,
      mask,
      tap,
      release,
      yaw: t * 0.03,
      pitch: -0.5,
      tick: t,
    })
  })
  function replay() {
    const game = new Arena(users, 'royale', 451, true)
    const cache = new Map()
    return frames.map((frame) => {
      const intent = readControls(frame)
      game.step([intent])
      return encode(game, 0, cache, intent.seq)
    })
  }
  assert.deepEqual(replay(), replay())
})
