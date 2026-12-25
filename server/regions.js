import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import { mountRegion, castReach } from '../src/island.js'
import { nearby, readRegion } from '../src/regions.js'

// At 29 units/s a fighter advances <10 units in ten steps. Begin preparing
// districts well before the 168-unit cast range, including the extent of a
// façade that crosses a tile boundary. A grabbed edge or live line keeps its
// district loaded even when the owner or another room moves away.
const travel = 10,
  clearance = 38
export const loadRadius = castReach + travel + clearance
const file = (tile) =>
  new URL('../public/nyc/' + tile.key + '.bin', import.meta.url)

function requested(rooms) {
  const next = new Map()
  function include(point, radius) {
    if (!point) return
    for (const tile of nearby(point.x, point.z, radius))
      next.set(tile.key, tile)
  }
  for (const room of rooms.values()) {
    if (!room.game) continue
    for (const actor of room.game.actors) {
      if (!actor.hp && !(actor.downBy >= 0)) continue
      include(actor, actor.hp ? loadRadius : clearance)
      include(actor.rope, clearance)
      include(actor.retract, clearance)
      include(actor.brace, clearance)
      include(actor.retractBrace, clearance)
      include(actor.pending, clearance)
      include(actor.ledge, clearance)
    }
  }
  return next
}

// The live host streams collision data between ticks. Deterministic offline
// replays can use synchronous loads and never depend on I/O ordering.
export function mapForRooms(rooms, { stream = false } = {}) {
  const tiles = new Map()
  let active = new Map(),
    worker
  function mount(tile, bytes) {
    const buf = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    )
    tiles.set(tile.key, mountRegion(readRegion(tile, buf)))
  }
  async function pump() {
    // Decode one tile per turn, always using the latest union of active rooms.
    const failed = new Set()
    for (;;) {
      const tile = [...active.values()].find(
        (t) => !tiles.has(t.key) && !failed.has(t.key),
      )
      if (!tile) return
      try {
        const bytes = await readFile(file(tile))
        if (active.has(tile.key)) mount(tile, bytes)
      } catch (error) {
        failed.add(tile.key)
        console.error('District unavailable', tile.key, error.message)
      }
      await setImmediate()
    }
  }
  return () => {
    active = requested(rooms)
    for (const [key, unmount] of tiles) {
      if (active.has(key)) continue
      unmount()
      tiles.delete(key)
    }
    if (stream) {
      if (!worker && tiles.size < active.size)
        worker = pump().finally(() => {
          worker = null
        })
      return worker
    }
    for (const [key, tile] of active)
      if (!tiles.has(key)) mount(tile, readFileSync(file(tile)))
  }
}
