import { buttons } from './fighters.js'
import { integrate } from './sim.js'

// Where would I land if I let go of travel here, keeping my steering?
// Use the same collision tests, air braking, dive and gravity as the server.
// Never put a marker behind a wall we hit first or on top of the water.
export function predictLanding(actor, yaw) {
  if (
    !actor.hp ||
    actor.ground ||
    actor.swimming ||
    actor.wall ||
    actor.climbing ||
    actor.trip ||
    actor.onFerry ||
    actor.stun
  )
    return null
  const p = { ...actor, rope: actor.rope && { ...actor.rope } }
  const mask =
    p.held & (buttons.W | buttons.S | buttons.A | buttons.D | buttons.Ctrl)
  const input = { mask, yaw, tap: 0 }
  for (let i = 1; i <= 78; i++) {
    integrate(p, input)
    if (p.wall || p.swimming) return null
    if (p.ground) return p.y > 0 && i >= 3 ? { x: p.x, y: p.y, z: p.z } : null
  }
  return null
}
