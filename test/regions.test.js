import { test } from 'node:test'
import { wallWinding, shopSpan } from '../src/facades.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  bounds,
  blocks,
  land,
  floor,
  inside,
  mountRegion,
  chooseAnchor,
  externalLand,
} from '../src/island.js'
import {
  regions,
  nearby,
  readRegion,
  outerShore,
  stops,
} from '../src/regions.js'
import { mapForRooms } from '../server/regions.js'
import { Arena, integrate, waterline } from '../src/sim.js'

function parse(tile) {
  const b = readFileSync(
    new URL('../public/nyc/' + tile.key + '.bin', import.meta.url),
  )
  return readRegion(tile, b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
}

test('shoreline stays inside the playable world and all stops are on land', () => {
  for (const p of outerShore)
    for (let i = 0; i < p.length; i += 2) {
      assert.ok(p[i] >= bounds.left && p[i] <= bounds.right)
      assert.ok(p[i + 1] >= bounds.top && p[i + 1] <= bounds.bottom)
    }
  assert.equal(stops.length, 8)
  for (const [i, [place, x, z]] of stops.entries()) {
    assert.equal(land(x, z), true, place)
    assert.equal(externalLand(x, z), i >= 4, place)
    if (i >= 4) {
      const all = nearby(x, z, 52).flatMap((t) => parse(t).buildings)
      assert.ok(
        all.some(
          (b) =>
            b.w >= 4 &&
            b.d >= 4 &&
            inside(b, b.x, b.z) &&
            Math.hypot(b.x - x, b.z - z) < 75,
        ),
        place,
      )
    }
  }
})
test('inland and coastal swimming follow the same shoreline test', () => {
  for (const [x, z] of [
    [-92, -835],
    [-355, 794],
  ]) {
    assert.equal(land(x, z), false)
    const p = new Arena([{ name: 'One', k: 0 }], 'roam').actors[0]
    Object.assign(p, { x, z, y: 1, ground: false })
    for (let i = 0; i < 30; i++) integrate(p, { mask: 1, yaw: 0 })
    assert.ok(p.swimming)
    assert.equal(p.y, waterline)
    assert.ok(p.z < z)
  }
})
test('the full city tile index decodes and rejects incomplete coordinate pairs', () => {
  let buildings = 0
  const seen = new Set()
  for (const t of regions) {
    assert.equal(seen.has(t.key), false)
    seen.add(t.key)
    const tile = parse(t)
    assert.ok(tile.buildings.length + tile.roads.length + tile.parks.length)
    for (const b of tile.buildings) {
      if (b.p.length < 6 || b.w <= 0 || b.d <= 0 || !(b.h > 0))
        assert.fail(t.key)
    }
    buildings += tile.buildings.length
  }
  // 865,164 surveyed lots, with contiguous row houses sharing a roof.
  assert.equal(buildings, 174302)
  assert.throws(() =>
    readRegion(regions[0], new Int16Array([12, 3, 2, 4]).buffer),
  )
})
test('mounting and removing a district restores roof and grapple indexes', () => {
  const n = blocks.length
  const b = {
    x: 4200,
    z: 4100,
    h: 40,
    p: [4195, 4095, 4205, 4095, 4205, 4105, 4195, 4105],
    l: 4195,
    r: 4205,
    t: 4095,
    b: 4105,
  }
  const p = { x: 4200, z: 4140, y: 0 }
  const unmount = mountRegion({ buildings: [b] })
  assert.equal(floor(b.x, b.z), 40)
  assert.equal(chooseAnchor(p, 0)?.y, 40)
  assert.equal(blocks.length, n)
  unmount()
  assert.equal(floor(b.x, b.z), 0)
  assert.equal(chooseAnchor(p, 0), null)
})
test('a streamed roof remains active for all rooms until the last user leaves', () => {
  const [, x, z] = stops[4]
  const roof = parse(nearby(x, z, 10)[0]).buildings.find(
    (b) => b.h > 15 && inside(b, b.x, b.z) && Math.hypot(b.x - x, b.z - z) < 80,
  )
  assert.ok(roof)
  const p = { hp: 100, x: roof.x, z: roof.z }
  const rooms = new Map([
    [1, { game: { actors: [p] } }],
    [2, { game: { actors: [p] } }],
  ])
  const refresh = mapForRooms(rooms)
  assert.equal(floor(p.x, p.z), 0)
  refresh()
  assert.ok(floor(p.x, p.z) >= roof.h)
  rooms.delete(1)
  refresh()
  assert.ok(floor(p.x, p.z) >= roof.h)
  rooms.delete(2)
  refresh()
  assert.equal(floor(p.x, p.z), 0)
})

test('facades face outward and use full signs at either polygon winding', () => {
  assert.equal(wallWinding([0, 0, 1, 0, 1, 1, 0, 1]), 1)
  assert.equal(wallWinding([0, 0, 0, 1, 1, 1, 1, 0]), -1)
  assert.equal(shopSpan(0.125), -1)
  for (let n = 3; n < 90; n++) {
    assert.ok(Number.isInteger(shopSpan(n / 8)))
    assert.ok(shopSpan(n / 8) > 0)
  }
})
