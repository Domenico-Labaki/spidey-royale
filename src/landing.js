import { buttons as key } from './fighters.js'
import { integrate } from './motion.js'

// Sample the exact Jump release now, including charge and any steering.
// A preview must never consume input, select another anchor, or mutate
// a live rope, even on the frame a second cast is still undecided.
export function predictLanding(actor, yaw) {
  if (
    !actor.hp ||
    actor.ground ||
    actor.swimming ||
    actor.wall ||
    actor.ledge ||
    actor.climbing ||
    actor.trip ||
    actor.onFerry ||
    actor.stun ||
    actor.grippedBy >= 0
  )
    return null
  const p = { ...actor }
  for (const k of ['rope', 'secondary', 'pending']) if (p[k]) p[k] = { ...p[k] }
  const mask = p.held & (key.W | key.S | key.A | key.D | key.Ctrl | key.Sprint)
  const attached = !!(p.gliding || p.rope)
  const input = {
    mask,
    yaw,
    tap: attached && !p.charge ? key.Shift : 0,
    release: attached ? key.Shift : 0,
  }
  for (let i = 0; i < 104; i++) {
    integrate(p, input)
    input.tap = input.release = 0
    if (p.wall || p.swimming || p.ledge) return null
    if (p.ground) return p.y > 0 ? { x: p.x, y: p.y, z: p.z } : null
  }
  return null
}
