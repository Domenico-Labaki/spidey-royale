// One simulation tick. Input events, the predictor and the server all use
// this path. Rendering, timers for attacks and network state live elsewhere.
import { buttons as key } from './fighters.js'
import {
  battery,
  torch,
  bounds,
  land,
  floor,
  inside,
  nearbyLots,
  clear,
  clamp,
  chooseAnchor,
  castReach,
} from './island.js'

const { max, min, hypot, sin, cos, atan2 } = Math
const step = 1 / 30
const gravity = 48
const radius = 0.26
const arm = 1.09
export const liftTicks = 180
export const waterline = -1.1
const styles = [
  {
    run: 8.1,
    turn: 18,
    swing: 21.5,
    reel: 19.6,
    leap: 16.9,
    grip: 6.6,
    brake: 24,
  },
  {
    run: 9,
    turn: 26,
    swing: 19.8,
    reel: 18.8,
    leap: 17.6,
    grip: 8.1,
    brake: 34,
  },
  {
    run: 7,
    turn: 13,
    swing: 19.3,
    reel: 18.9,
    leap: 15.5,
    grip: 5.5,
    brake: 19,
  },
  {
    run: 7.5,
    turn: 17,
    swing: 17.5,
    reel: 0,
    leap: 15.7,
    grip: 5.2,
    brake: 25,
  },
]
export function initialMotion() {
  return {
    vx: 0,
    vy: 0,
    vz: 0,
    held: 0,
    casts: 0,
    rope: null,
    secondary: null,
    pending: null,
    travelTicks: 0,
    travelYaw: 0,
    charge: 0,
    lift: liftTicks,
    ledge: null,
    preventGrab: false,
    miss: 0,
    diving: false,
    gliding: false,
    bank: 0,
    ground: true,
    swimming: false,
    wall: false,
    wallRun: false,
    climbing: false,
    braking: false,
  }
}
const near = (a, b, amount) => a + clamp(b - a, -amount, amount)
const span = (a, b) => hypot(a.x - b.x, a.y - b.y, a.z - b.z)
function endGesture(p) {
  p.travelTicks = 0
  p.secondary = p.pending = null
  p.braking = false
}
export function detach(p) {
  if (p.ledge || p.climbing) p.preventGrab = true
  p.rope = p.ledge = null
  p.gliding = p.climbing = p.diving = p.wallRun = false
  p.charge = p.bank = 0
  endGesture(p)
}
function approach(p, x, z, amount) {
  const f = min(1, amount / (hypot(x - p.vx, z - p.vz) || 1))
  p.vx += (x - p.vx) * f
  p.vz += (z - p.vz) * f
}
function limit(p, speed) {
  const v = hypot(p.vx, p.vz)
  if (v > speed) {
    p.vx *= speed / v
    p.vz *= speed / v
  }
}
function ferry(p) {
  detach(p)
  const a = p.trip > 0 ? battery : torch,
    b = p.trip > 0 ? torch : battery
  const u = (p.ferry = min(1, (Math.round((p.ferry || 0) * 180) + 1) / 180))
  p.ground = p.wall = p.swimming = p.preventGrab = false
  p.x = a.x + (b.x - a.x) * u
  p.z = a.z + (b.z - a.z) * u
  p.y = a.y + (b.y - a.y) * u + 4 * u * (1 - u) * 88
  p.vx = (b.x - a.x) / 6
  p.vz = (b.z - a.z) / 6
  p.vy = (b.y - a.y + 352 * (1 - 2 * u)) / 6
  if (u === 1) p.vx = p.vy = p.vz = p.trip = 0
}

// A contact has the actual point on an edge and an outward unit normal.
// Against a moving disc, each polygon edge is a strip with round ends.
// Solve the first time of entry into either part, including oblique hits.
function contact(p, dx, dz, dy, reach = radius) {
  const len2 = dx * dx + dz * dz
  const query = nearbyLots(p.x + dx * 0.5, p.z + dz * 0.5)
  let hit,
    at = 1.000001,
    best = Infinity
  const x0 = min(p.x, p.x + dx) - reach,
    x1 = max(p.x, p.x + dx) + reach
  const z0 = min(p.z, p.z + dz) - reach,
    z1 = max(p.z, p.z + dz) + reach
  for (const lot of query) {
    if (
      lot.h <= min(p.y, p.y + dy) + 1e-6 ||
      lot.r < x0 ||
      lot.l > x1 ||
      lot.b < z0 ||
      lot.t > z1
    )
      continue
    const poly = lot.p
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const x = poly[j],
        z = poly[j + 1],
        ex = poly[i] - x,
        ez = poly[i + 1] - z
      const qx = p.x - x,
        qz = p.z - z
      const ll = ex * ex + ez * ez
      if (ll < 1e-9) continue
      let t = 0,
        u = clamp((qx * ex + qz * ez) / ll, 0, 1)
      const distance = (qx - u * ex) ** 2 + (qz - u * ez) ** 2
      if (distance > reach * reach + 1e-8) {
        if (!len2) continue
        const cross = qx * ez - qz * ex,
          rate = dx * ez - dz * ex
        t =
          cross * rate < 0
            ? (Math.sign(cross) * reach * Math.sqrt(ll) - cross) / rate
            : Infinity
        const dot = qx * dx + qz * dz,
          disc = dot * dot - len2 * (qx * qx + qz * qz - reach * reach)
        u = ((qx + dx * t) * ex + (qz + dz * t) * ez) / ll
        if (!(u >= 0 && u <= 1)) t = Infinity
        if (dot < 0 && disc >= 0) {
          const corner = (-dot - Math.sqrt(disc)) / len2
          if (corner < t && corner >= 0) {
            t = corner
            u = 0
          }
        }
      }
      if (t < 0 || t > at || (dy >= 0 && p.y + t * dy >= lot.h - 1e-6)) continue
      const edgeX = x + u * ex,
        edgeZ = z + u * ez
      const nx = p.x + dx * t - edgeX,
        nz = p.z + dz * t - edgeZ,
        d = hypot(nx, nz)
      if (d < 1e-8 || (len2 && dx * nx + dz * nz >= -1e-8)) continue
      if (at === t && d >= best) continue
      at = t
      best = d
      hit = { t, x: edgeX, z: edgeZ, nx: nx / d, nz: nz / d, h: lot.h }
    }
  }
  return hit
}

function hang(p, c) {
  // Only an exposed edge with room beneath it can be held.
  const x = c.x + c.nx * radius,
    z = c.z + c.nz * radius
  if (
    floor(x, z, 0.12) > c.h - arm + 0.01 ||
    floor(c.x - c.nx * 0.1, c.z - c.nz * 0.1) !== c.h
  )
    return false
  detach(p)
  p.ledge = { x: c.x, y: c.h, z: c.z }
  p.x = x
  p.z = z
  p.y = c.h - arm
  p.vx = p.vy = p.vz = 0
  p.yaw = atan2(-c.nx, c.nz)
  p.wall = true
  p.ground = p.preventGrab = p.swimming = false
  return true
}
function vault(p) {
  const a = p.ledge,
    facing = atan2(a.x - p.x, p.z - a.z),
    x = a.x + sin(facing) * 0.47,
    z = a.z - cos(facing) * 0.47
  if (
    floor(x, z) !== a.y ||
    floor(x, z, 0.26) > a.y ||
    !clear({ ...p, y: a.y }, { x, y: a.y + 0.06, z }, 0.06)
  )
    return
  detach(p)
  p.x = x
  p.y = a.y
  p.z = z
  p.ground = true
  p.wall = p.preventGrab = false
}

function climb(p, c, up, side, mask, style) {
  const charge = p.charge
  detach(p)
  p.charge = charge
  p.yaw = atan2(-c.nx, c.nz)
  p.climbing = p.wall = true
  p.ground = p.swimming = p.preventGrab = false
  p.wallRun = !!(mask & key.Sprint) && (!!side || up > 0)
  const speed = style.grip * (p.wallRun ? 1.7 : 1)
  p.vx = c.nz * side * speed
  p.vz = -c.nx * side * speed
  p.vy = up * speed
  // Traverse the contacted plane. A missing continuation or a higher
  // perpendicular wall stops a sideways step at a corner.
  const x = c.x + c.nx * radius,
    z = c.z + c.nz * radius
  const tx = x + p.vx * step,
    tz = z + p.vz * step
  if (
    !side ||
    (floor(tx - c.nx * 0.33, tz - c.nz * 0.33) > p.y &&
      floor(tx, tz, 0.19) <= p.y)
  ) {
    p.x = tx
    p.z = tz
  } else p.vx = p.vz = 0
  if (p.y + p.vy * step >= c.h - arm && up > 0 && hang(p, c)) return
  const support = floor(p.x, p.z)
  p.y = min(c.h - 0.05, p.y + p.vy * step)
  if (p.y <= support && (up < 0 || support > 0)) {
    p.y = support
    p.vy = 0
    p.ground = true
    p.climbing = p.wallRun = false
  }
}

function move(p, dx, dz, mask, style) {
  const vx = p.vx * step,
    vy = p.vy * step,
    vz = p.vz * step
  let x = p.x + vx,
    y = p.y + vy,
    z = p.z + vz
  let wall = contact(p, vx, vz, vy)
  // Test the feet at the instant of crossing each horizontal surface.
  // Descending into the footprint should land, even at the edge.
  let roof = -Infinity
  if (vy < 0) {
    for (const lot of nearbyLots(p.x + vx * 0.5, p.z + vz * 0.5)) {
      if (lot.h > p.y + 0.00001 || lot.h < y - 0.00001 || lot.h <= roof)
        continue
      const f = vy ? clamp((lot.h - p.y) / vy, 0, 1) : 1
      if (wall && f > wall.t && wall.h > lot.h) continue
      if (inside(lot, p.x + vx * f, p.z + vz * f, 0.08)) roof = lot.h
    }
  }
  if (wall && wall.h <= roof) wall = null
  if (!wall && roof > 0) {
    const f = clamp((roof - p.y) / vy, 0, 1)
    x = p.x + vx * f
    z = p.z + vz * f
  }
  p.wall = !!wall
  p.climbing = p.wallRun = false
  if (wall) {
    const { nx, nz, t } = wall
    if (mask & key.Climb && !p.stun && !p.preventGrab) {
      climb(
        p,
        wall,
        Number(!!(mask & key.W)) - Number(!!(mask & key.S)),
        Number(!!(mask & key.D)) - Number(!!(mask & key.A)),
        mask,
        style,
      )
      return
    }
    const normal = p.vx * nx + p.vz * nz
    p.vx -= nx * normal
    p.vz -= nz * normal
    const sx = wall.x + nx * radius,
      sz = wall.z + nz * radius
    const rx = p.vx * step * (1 - t),
      rz = p.vz * step * (1 - t)
    const stop = contact(
      { x: sx, z: sz, y: p.y + vy * t },
      rx,
      rz,
      vy * (1 - t),
    )
    x = sx + rx * (stop?.t ?? 1)
    z = sz + rz * (stop?.t ?? 1)
    if (stop) p.vx = p.vz = 0
    if (p.rope || p.gliding) detach(p)
    if (normal < -4) {
      y = min(y, p.y)
      p.vy = min(0, p.vy)
    }
  }
  const support = floor(x, z)
  if (
    support > 0 &&
    support > y + 0.0001 &&
    support > roof &&
    support > p.y + 0.0001
  ) {
    // Fail closed for overlapping buildings at a streamed tile boundary.
    x = p.x
    z = p.z
    p.vx = p.vz = 0
    p.wall = true
  }
  // Sliding around a corner may end above an adjacent, lower roof.
  // Take only a surface we crossed downwards along the deflected path.
  if (wall && support <= p.y && support >= y && support > 0)
    roof = max(roof, support)
  let ground = land(x, z)
  if (ground && y < 0 && p.y < 0 && (p.vy > 0 || p.y < waterline - 0.05)) {
    // Surface before stepping over a bank. A swimmer cannot pass below
    // the street or teleport out of a dive by pressing against the shore.
    x = p.x
    z = p.z
    ground = land(x, z)
  }
  if (vy === 0 && p.y === floor(x, z)) roof = p.y
  p.x = clamp(x, bounds.left, bounds.right)
  p.z = clamp(z, bounds.top, bounds.bottom)
  p.y = y
  p.ground = false
  if ((ground || roof > 0) && y <= max(0, roof) + 0.00001 && p.vy <= 0) {
    const impact = p.vy
    p.y = max(0, roof)
    p.vy = 0
    p.swimming = false
    p.ground = true
    if (impact < 0 && !p.stun) {
      // Use the impact impulse to plant the feet. The next step may run
      // straight off the roof if the player keeps pressing forward.
      limit(p, p.k === 1 ? 2.8 : 4)
    }
    if (p.rope || p.gliding || p.diving) detach(p)
  } else if (!ground && y <= waterline + 0.01) {
    if (!p.swimming) {
      detach(p)
      limit(p, 5.5)
    }
    p.swimming = true
    p.y = near(
      clamp(y, waterline - 2.6, waterline),
      mask & key.Ctrl ? waterline - 2.6 : waterline,
      0.12,
    )
    p.vy = 0
    p.diving = !!(mask & key.Ctrl)
  } else p.swimming = false
  if (p.ground || p.swimming || p.stun || p.vy > 0) return
  const lip = contact(p, 0, 0, 0, 0.47)
  if (!lip) {
    p.preventGrab = false
    return
  }
  if (
    !p.preventGrab &&
    !p.diving &&
    dx * lip.nx + dz * lip.nz < -0.53 &&
    lip.h > p.y + 0.08 &&
    lip.h <= p.y + arm + max(0, -vy) &&
    !p.rope &&
    !p.gliding
  )
    hang(p, lip)
}

// Travel presses are edges. There is no armed auto-cast when a miss later
// comes within range. The second press captures its own view immediately.
function latch(p, a, yaw, style) {
  const takeoff = p.ground || p.swimming
  if (p.k !== 3 && !a) {
    p.miss = 0.24
    return
  }
  const first = !p.gliding && !p.rope
  if (p.ledge) p.preventGrab = true
  p.ledge = null
  p.wall = p.ground = p.swimming = p.climbing = p.wallRun = p.diving = false
  p.miss = 0
  if (p.k === 3) {
    p.gliding = true
    p.yaw = yaw
    if (!first) {
      const speed = hypot(p.vx, p.vz)
      p.vx = sin(yaw) * speed
      p.vz = -cos(yaw) * speed
    }
  } else p.rope = { ...a, len: span(p, a), age: 0 }
  ++p.casts
  if (takeoff) {
    p.vy = style.leap
    if (hypot(p.vx, p.vz) < 6) {
      p.vx = sin(yaw) * 8
      p.vz = -cos(yaw) * 8
    }
  } else if (first) p.vy = max(-0.8, p.vy)
}
function cast(p, mask, tap, release, yaw, pitch, side, style) {
  if (tap & key.Shift) endGesture(p)
  else if (tap & key.Space) {
    const a = p.k === 3 ? null : chooseAnchor(p, yaw, side, pitch)
    if (p.rope || p.gliding) {
      p.pending = a
      p.travelYaw = yaw + side * 0.4
      p.travelTicks = 1
    } else latch(p, a, yaw + side * 0.4, style)
  }
  if (!p.travelTicks) return
  if (release & key.Space) {
    if (!p.braking) {
      const a = p.pending
      const valid =
        a && span(p, a) <= castReach + 0.01 && a.y > p.y + 1 && clear(p, a)
      latch(p, valid ? a : null, p.travelYaw, style)
    }
    endGesture(p)
  } else if (mask & key.Space) {
    if (!(tap & key.Space)) p.travelTicks = min(5, p.travelTicks + 1)
    if (p.travelTicks === 5) {
      p.braking = true
      if (p.pending && clear(p, p.pending)) p.secondary = p.pending
      p.pending = null
    }
  }
}
// A queued recovery on the last tick of shared stun casts after contact.
// No extra physics step or second press is introduced.
export function resumeTravel(p, { yaw, pitch, mask }) {
  const side = Number(!!(mask & key.D)) - Number(!!(mask & key.A))
  cast(p, mask, key.Space, key.Space, yaw, pitch, side, styles[p.k])
}
function jump(p, style, dx, dz) {
  if (p.ledge) {
    vault(p)
    return
  }
  const strength = p.charge
  if (p.rope || p.gliding) {
    const r = p.rope
    // The launch consumes the energy built up while charging. A rapid
    // tap keeps the current tangent and cannot pump free vertical speed.
    let launch = max(0, strength - 0.05) * min(1, (r?.age ?? 1) * 3)
    if (p.gliding) {
      // A charged dismount uses the same lift as powered climb. A full
      // dismount consumes two seconds of thrust, even on immediate remount.
      launch = min(launch, p.lift / 60)
      p.lift = max(0, p.lift - Math.round(launch * 60))
    }
    const speed = hypot(p.vx, p.vz)
    p.vy = min(25, p.vy + launch * min(14, 4 + speed * 0.5))
    if (speed > 0.1) {
      p.vx += (launch * 3 * p.vx) / speed
      p.vz += (launch * 3 * p.vz) / speed
    }
  } else if (p.climbing || (p.wall && !p.ground)) {
    p.vx = -sin(p.yaw) * (7 + strength * 3)
    p.vz = cos(p.yaw) * (7 + strength * 3)
    p.vy = style.leap + strength * 4
    p.preventGrab = true
  } else if (p.ground || p.swimming) {
    p.vy = style.leap + strength * 8
    approach(p, dx * style.run, dz * style.run, 4)
  } else return
  detach(p)
  p.wall = p.ground = p.swimming = false
}

function ride(p, style, dx, dz, forward, mask, speed) {
  const target = forward < 0 ? p.yaw : dx || dz ? atan2(dx, -dz) : p.yaw
  const turn = atan2(sin(target - p.yaw), cos(target - p.yaw))
  p.yaw += clamp(turn, -0.115, 0.115)
  p.bank = near(p.bank, clamp(turn * 1.8, -1, 1), 0.14)
  const boost = mask & key.Sprint
  const braking = p.braking || forward < 0
  const cruise =
    (braking ? 2.5 : boost ? style.swing : forward ? 14 : 10.5) * speed
  approach(
    p,
    sin(p.yaw) * cruise,
    -cos(p.yaw) * cruise,
    (braking ? style.brake : 21) * step,
  )
  const lift = p.lift > 0 && !p.diving && (braking || (boost && p.y < 120))
  if (lift) --p.lift
  const climb = p.diving ? -10 : lift ? (braking ? -0.9 : 4) : -1.8
  p.vy = near(p.vy, climb, step * 16)
}
function swing(p, style, dx, dz, forward, mask, speed) {
  const rope = p.rope,
    brake = p.braking || forward < 0
  rope.age += step
  const x = rope.x - p.x,
    y = rope.y - p.y,
    z = rope.z - p.z
  const dist = hypot(x, y, z)
  if (dist < 0.1) {
    detach(p)
    return
  }
  const reel =
    (brake ? 0 : forward || mask & key.Sprint ? style.reel : style.reel * 0.5) *
    speed
  if (brake) {
    approach(p, 0, 0, step * style.brake)
    if (p.secondary) {
      const b = p.secondary
      const length = max(1, span(p, b))
      const radial =
        (p.vx * (p.x - b.x) + p.vy * (p.y - b.y) + p.vz * (p.z - b.z)) / length
      if (radial > 0) {
        p.vx += ((b.x - p.x) * radial) / length
        p.vz += ((b.z - p.z) * radial) / length
        p.vy += ((b.y - p.y) * radial) / length
      }
    }
  } else {
    // Tangential steering and the powered reel are independent. A slack
    // line cannot influence speed other than taking up that slack.
    const boost = mask & key.Sprint ? 1.35 : 1
    const force = style.turn * step * boost
    p.vx += dx * force
    p.vz += dz * force
  }
  limit(p, style.swing * speed)
  rope.len = max(min(rope.len, 6), min(rope.len, dist + 0.38) - reel * step)
  const rx = x - p.vx * step,
    ry = y - p.vy * step,
    rz = z - p.vz * step
  const after = hypot(rx, ry, rz)
  if (after > rope.len) {
    const correction = (after - rope.len) / (after * step)
    p.vx += rx * correction
    p.vy += ry * correction
    p.vz += rz * correction
    // Remove any residual outward velocity even on a very tight arc.
    const outward = -(p.vx * rx + p.vy * ry + p.vz * rz) / (after * after)
    if (outward > 0) {
      p.vx += rx * outward
      p.vy += ry * outward
      p.vz += rz * outward
    }
    limit(p, style.swing * speed)
    p.vy = clamp(p.vy, -60, 28)
    // The motor pays out if the rider hits their speed limit.
    rope.len = max(
      rope.len,
      hypot(x - p.vx * step, y - p.vy * step, z - p.vz * step),
    )
  }
}

export function integrate(p, input = {}) {
  const mask = input.mask || 0,
    previous = p.held
  const tap = input.tap ?? mask & ~previous,
    release = input.release ?? (previous | tap) & ~mask
  p.held = mask
  if (p.trip) {
    ferry(p)
    return
  }
  if (input.cancel || p.stun > 0 || p.grippedBy >= 0) {
    p.charge = 0
    endGesture(p)
  }
  if (p.grippedBy >= 0) return
  p.miss = max(0, (p.miss || 0) - step)
  const canAct = !input.cancel && !p.stun && !(p.grip >= 0)
  const active = canAct ? mask : 0
  const yaw = input.yaw ?? p.yaw
  const style = styles[p.k] || styles[0]
  const side = Number(!!(active & key.D)) - Number(!!(active & key.A))
  const forward = Number(!!(active & key.W)) - Number(!!(active & key.S))
  const heading = yaw + atan2(side, forward)
  const dx = side || forward ? sin(heading) : 0,
    dz = side || forward ? -cos(heading) : 0
  const speed = (p.boost === 1 ? 1.15 : 1) * (p.hench ? 0.76 : 1)
  // Mounting again never replenishes lift. A coast still works on an empty
  // board, with a shallow sink until a landing or water entry.
  if (p.k === 3 && (p.ground || p.swimming)) p.lift = liftTicks
  if (canAct) {
    cast(p, mask, tap, release, yaw, input.pitch || 0, side, style)
    if (tap & key.Shift) p.charge = 0.05
    else if (mask & key.Shift && p.charge) p.charge = min(1, p.charge + 0.05)
    if (release & key.Shift && p.charge) {
      jump(p, style, dx, dz)
      p.charge = 0
    }
  }
  if (p.ledge) {
    if (dx * sin(p.yaw) - dz * cos(p.yaw) < -0.5) {
      const out = p.yaw
      detach(p)
      p.vx = -sin(out) * 2
      p.vz = cos(out) * 2
    } else return
  }
  if ((active & key.Climb || p.preventGrab) && !p.rope && !p.gliding) {
    const c = contact(p, 0, 0, 0, 0.48)
    if (!c) p.preventGrab = false
    else if (
      !p.preventGrab &&
      (p.climbing || p.wall || dx * c.nx + dz * c.nz < -0.3)
    ) {
      climb(p, c, forward, side, active, style)
      return
    }
  }
  if (p.climbing) p.vy = min(p.vy, 0)
  const locked = p.lock > 0 || p.stun > 0 || p.grip >= 0
  p.diving =
    !!(active & key.Ctrl) &&
    !p.rope &&
    !p.ground &&
    (!p.gliding || (!(tap & key.Space) && (p.diving || !!(tap & key.Ctrl))))
  if (!p.gliding && ((!p.ground && !p.swimming) || p.vy > 0)) {
    p.vy = max(-60, p.vy - step * gravity * (p.diving ? 2.3 : 1))
  }
  if (p.gliding) ride(p, style, dx, dz, forward, active, speed)
  else if (p.rope) swing(p, style, dx, dz, forward, active, speed)
  else if (!locked) {
    if (p.ground || p.swimming) {
      const pace =
        (p.swimming ? 5.5 : style.run * (active & key.Sprint ? 1.43 : 1)) *
        speed
      approach(
        p,
        dx * pace,
        dz * pace,
        (p.swimming ? 17 : forward || side ? 42 : 72) * step * speed,
      )
    } else if (forward || side) {
      const top = max(12 * speed, hypot(p.vx, p.vz))
      if (forward < 0 && p.vx * dx + p.vz * dz < 0)
        approach(p, 0, 0, style.brake * step)
      else approach(p, dx * top, dz * top, style.turn * step)
    } else approach(p, 0, 0, 2 * step)
  } else if (p.stun && p.ground) approach(p, 0, 0, 18 * step)
  if (!p.gliding && !locked && hypot(p.vx, p.vz) > 0.2)
    p.yaw = atan2(p.vx, -p.vz)
  limit(p, 29)
  move(p, dx, dz, active, style)
  if (p.rope && !clear(p, p.rope)) detach(p)
  if (p.secondary && !clear(p, p.secondary)) p.secondary = null
}
