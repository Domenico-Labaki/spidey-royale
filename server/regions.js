import { readFileSync } from 'node:fs'
import { mountRegion } from '../src/island.js'
import { nearby, readRegion } from '../src/regions.js'

// Keep map data around active players only. Match state still lives on the server.
export function mapForRooms(rooms) {
  const tiles = new Map()
  return () => {
    const active = new Set()
    for (const room of rooms.values()) {
      if (!room.game) continue
      for (const actor of room.game.actors) {
        if (!actor.hp) continue
        for (const tile of nearby(actor.x, actor.z, 145)) {
          active.add(tile.key)
          if (tiles.has(tile.key)) continue
          const bytes = readFileSync(
            new URL('../public/nyc/' + tile.key + '.bin', import.meta.url),
          )
          const parsed = readRegion(
            tile,
            bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.length,
            ),
          )
          tiles.set(tile.key, mountRegion(parsed))
        }
      }
    }
    for (const [key, unmount] of tiles)
      if (!active.has(key)) {
        unmount()
        tiles.delete(key)
      }
  }
}
