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
  zipAnchor,
  brakeAnchors,
} from './island.js'

const { max, min, hypot, sin, cos, atan2 } = Math
const step = 1 / 30
const gravity = 48
const radius = 0.26
const arm = 1.09
export const liftTicks = 180
export const waterline = -1.1
export const zipDuration = 14,
  zipCooldown = 22,
  brakeDuration = 32,
  bombDuration = 15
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
    brace: null,
    brakeTicks: 0,
    bombTicks: 0,
    retract: null,
    retractBrace: null,
    retractTicks: 0,
    castQueued: false,
    zipPending: false,
    zipTicks: 0,
    zipCooldown: 0,
    jumpTicks: 0,
    pending: null,
    travelTicks: 0,
    travelYaw: 0,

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
export const castTicks = 5,
  retractionTicks = 3
function endGesture(p) {
  p.travelTicks = p.zipTicks = p.brakeTicks = 0
  p.pending = p.rope = p.brace = null
  p.braking = p.gliding = p.zipPending = p.castQueued = false
  p.bank = 0
}
function retract(p) {
  const a = p.rope || p.pending
  const fraction = p.travelTicks ? p.travelTicks / castTicks : 1
  p.retract = a ? { x: a.x, y: a.y, z: a.z, fraction } : null
  p.retractBrace = p.brace
  p.retractTicks = retractionTicks
  endGesture(p)
}
export function detach(p) {
  if (p.ledge || p.climbing) p.preventGrab = true
  p.ledge = p.retract = p.retractBrace = null
  p.retractTicks = p.jumpTicks = p.bombTicks = 0
  p.climbing = p.diving = p.wallRun = false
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

// Reserve one contact frame for the hands. A safe catch always carries the
// rider over the lip on the next tick, including with all keys released.
function roofStep(edge, yaw) {
  const x = edge.x + sin(yaw) * 0.47,
    z = edge.z - cos(yaw) * 0.47,
    y = edge.y
  if (floor(x, z) !== y || floor(x, z, radius) > y) return null
  if (!clear(edge, { x, y: y + 0.06, z }, 0.06)) return null
  return { x, y, z }
}
function catchRoof(p, c) {
  const x = c.x + c.nx * radius,
    z = c.z + c.nz * radius,
    edge = { x: c.x, y: c.h, z: c.z },
    yaw = atan2(-c.nx, c.nz)
  if (
    floor(x, z, 0.12) > c.h - arm + 0.01 ||
    floor(c.x - c.nx * 0.1, c.z - c.nz * 0.1) !== c.h ||
    !roofStep(edge, yaw)
  )
    return false
  detach(p)
  p.ledge = edge
  p.x = x
  p.z = z
  // A shallow approach must not first drag the feet down to a full hang.
  p.y = max(p.y, c.h - arm)
  p.vx = p.vy = p.vz = 0
  p.yaw = yaw
  p.wall = true
  p.ground = p.preventGrab = p.swimming = false
  return true
}

function climb(p, c, up, side, mask, style) {
  detach(p)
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
  if (p.y + p.vy * step >= c.h - arm && up > 0 && catchRoof(p, c)) return
  const support = floor(p.x, p.z)
  p.y = min(c.h - 0.05, p.y + p.vy * step)
  if (p.y <= support && (up < 0 || support > 0)) {
    p.y = support
    p.vy = 0
    p.ground = true
    p.climbing = p.wallRun = false
  }
}

function move(p, dx, dz, mask, style, incomingY) {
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
    // Contact only cancels velocity into the wall. Retain the line, its
    // original anchor and the tangential motion, even during a hard hit.
    if (p.rope || p.gliding || p.zipTicks) {
      // The motor cannot turn a head-on impact into a wall climb.
      p.vy = min(p.vy, max(0, incomingY - gravity * step))
      y = p.y + p.vy * step
    } else if (normal < -4) {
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
    p.jumpTicks = 0
    if (!p.braking && (p.rope || p.gliding || p.zipTicks)) retract(p)
    p.diving = false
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
    !p.travelTicks &&
    !p.castQueued &&
    !p.zipTicks &&
    !p.diving &&
    dx * lip.nx + dz * lip.nz < -0.53 &&
    lip.h > p.y + 0.08 &&
    lip.h <= p.y + arm + max(0, -vy) &&
    !p.rope &&
    !p.gliding
  )
    catchRoof(p, lip)
}

// A cast locks the surface and input heading at press time. A second
// press during retrieval may reserve the next cast, never shorten either
// animation. A zip, unlike a sustained line, commits even on a brief tap.
function queueCast(p, mask, yaw, pitch, zip, brake = false) {
  const right = Number(!!(mask & key.D)) - Number(!!(mask & key.A))
  const forward = Number(!!(mask & key.W)) - Number(!!(mask & key.S))
  const angle = yaw + (zip ? atan2(right, forward) : brake ? 0 : right * 0.4)
  const pair = brake && p.k !== 3 ? brakeAnchors(p, angle) : null
  const dt = (castTicks - 1 + p.retractTicks) * step
  const arrival =
    !p.ground && !zip && !brake && p.k !== 3
      ? {
          x: p.x + p.vx * dt,
          z: p.z + p.vz * dt,
          y: p.y + dt * (p.vy - gravity * dt * 0.5),
        }
      : null
  const a =
    p.k === 3
      ? null
      : brake
        ? pair?.[0]
        : zip
          ? zipAnchor(p, angle)
          : chooseAnchor(p, angle, 0, pitch, arrival)
  if (!zip && !a && p.k !== 3) {
    if (p.castQueued) endGesture(p)
    p.miss = 0.24
    return
  }
  if (p.ledge || p.climbing) p.preventGrab = true
  p.ledge = null
  p.climbing = p.wallRun = false
  p.jumpTicks = 0
  if (zip) p.vy = min(0, p.vy)
  p.travelYaw = angle
  p.pending = a
  p.brace = pair?.[1] ?? null
  p.braking = brake
  p.brakeTicks = brake ? brakeDuration : 0
  p.zipPending = zip
  p.castQueued = !!p.retractTicks
  p.travelTicks = p.castQueued ? 0 : 1
  p.miss = 0
}

function connect(p, style) {
  const a = p.pending,
    yaw = p.travelYaw
  const valid =
    a && span(p, a) <= castReach + 0.01 && a.y > p.y + 0.1 && clear(p, a)
  const zip = p.zipPending,
    brace = p.brace,
    brake = p.braking,
    ticks = p.brakeTicks
  const takeoff = p.ground || p.swimming
  endGesture(p)
  if (!valid && !zip && !brake && p.k !== 3) {
    p.miss = 0.24
    return
  }
  p.ground = p.wall = p.swimming = p.diving = false
  p.casts++
  if (zip) {
    p.pending = valid ? a : null
    p.zipTicks = zipDuration
    p.zipCooldown = zipCooldown
    p.yaw = yaw
    const pace = clamp(p.vx * sin(yaw) - p.vz * cos(yaw), 9, 21)
    p.vx = sin(yaw) * pace
    p.vz = -cos(yaw) * pace
    p.vy = 12.2
    return
  }
  p.braking = brake
  p.brace = brace
  p.brakeTicks = ticks
  if (p.k === 3) {
    p.gliding = true
    p.yaw = yaw
  } else p.rope = { ...a, len: span(p, a), age: 0 }
  if (brake) {
    if (takeoff) p.vy = 0
  } else if (takeoff) {
    p.vy = style.leap
    if (hypot(p.vx, p.vz) < 6) {
      p.vx = sin(yaw) * 8
      p.vz = -cos(yaw) * 8
    }
  } else p.vy = max(-0.8, p.vy)
}

export function resumeTravel(p, { yaw, pitch = 0, mask }) {
  if (mask & key.Space) queueCast(p, mask, yaw, pitch, false)
}
function jump(p, style, dx, dz) {
  if (p.ledge) return
  if (p.climbing || (p.wall && !p.ground)) {
    const c = contact(p, 0, 0, 0, 0.48)
    if (!c) return
    p.vx = c.nx * 8
    p.vz = c.nz * 8
    p.preventGrab = true
  } else if (p.ground || p.swimming) {
    approach(p, dx * style.run, dz * style.run, 4)
  } else return
  detach(p)
  p.vy = style.leap
  p.jumpTicks = 12
  p.ground = p.wall = p.swimming = false
}

function travel(p, mask, tap, release, yaw, pitch, style, dx, dz) {
  if (p.retractTicks && !--p.retractTicks) p.retract = p.retractBrace = null
  if (p.zipTicks && !--p.zipTicks) retract(p)
  if (p.brakeTicks) --p.brakeTicks
  const held = mask | tap
  const chord =
    !!(tap & (key.Shift | key.Space)) && held & key.Space && held & key.Shift
  // A new hold during the burst reserves a normal cast. Let the zip
  // retract first but keep its momentum and the fresh aim.
  const press = !!(tap & key.Space)
  const brake = !!(tap & key.Brake)
  // The blast requires a real press while falling. A tap spends the
  // impulse even if the board folds before it can finish deploying.
  if (p.k === 3) {
    if (p.bombTicks) --p.bombTicks
    if (brake || chord) {
      if (p.bombTicks && brake) p.vy = min(0, p.vy)
      p.bombTicks = 0
    } else if (
      press &&
      p.vy < 0 &&
      !p.bombTicks &&
      !p.ground &&
      !p.swimming &&
      !p.ledge &&
      !p.climbing &&
      !p.zipPending &&
      !p.zipTicks &&
      !p.braking
    ) {
      p.bombTicks = bombDuration
      p.vy = 27
      p.diving = false
    }
  }
  if (press && !chord && (p.braking || (p.zipTicks && mask & key.Space)))
    retract(p)
  if (chord && !p.zipPending && p.zipCooldown < castTicks) {
    // A second part of the chord during wind-up redirects the cast in
    // progress. A line which is already taut has to reel in first.
    if (p.rope || p.gliding) retract(p)
    queueCast(p, mask, yaw, pitch, true)
  } else if (brake && !chord && !p.zipPending) {
    if (p.rope || p.gliding || p.zipTicks || p.travelTicks) retract(p)
    queueCast(p, mask, yaw, pitch, false, true)
  } else if (!p.zipTicks && !p.zipPending) {
    if (
      press &&
      !chord &&
      !p.rope &&
      !p.gliding &&
      !p.travelTicks &&
      !p.castQueued
    )
      queueCast(p, mask, yaw, pitch, false)
    else if (tap & key.Shift && !chord) jump(p, style, dx, dz)
    else if (
      (p.braking || (mask & key.Space && !(release & key.Space))) &&
      p.travelTicks &&
      ++p.travelTicks >= castTicks
    )
      connect(p, style)
  } else if (p.zipPending && p.travelTicks && ++p.travelTicks >= castTicks)
    connect(p, style)
  // A quick double tap makes one finite stop. Holding the second press
  // through attachment instead makes release take effect immediately.
  if (p.braking && (p.rope || p.gliding) && mask & key.Space) p.brakeTicks = 0
  if (
    !p.brakeTicks &&
    !p.zipPending &&
    !p.zipTicks &&
    (!(mask & key.Space) || release & key.Space)
  ) {
    if (p.castQueued) endGesture(p)
    else if (p.rope || p.gliding || p.travelTicks) retract(p)
  }
  if (p.castQueued && !p.retractTicks) {
    p.castQueued = false
    p.travelTicks = 1
  }
  if (!(mask & key.Shift) || release & key.Shift) p.jumpTicks = 0
  else if (p.jumpTicks && !(tap & key.Shift)) --p.jumpTicks
}

function ride(p, style, dx, dz, forward, mask, speed) {
  const target = dx || dz ? atan2(dx, -dz) : p.yaw
  const turn = atan2(sin(target - p.yaw), cos(target - p.yaw))
  p.yaw += clamp(turn, -0.115, 0.115)
  p.bank = near(p.bank, clamp(turn * 1.8, -1, 1), 0.14)
  const boost = mask & key.Sprint
  const braking = p.braking
  const cruise =
    (braking ? 0 : boost ? style.swing : forward ? 14 : 10.5) * speed
  approach(
    p,
    sin(p.yaw) * cruise,
    -cos(p.yaw) * cruise,
    (braking ? style.brake * 1.24 + max(0, hypot(p.vx, p.vz) - 15) * 1.8 : 21) *
      step,
  )
  const lift = p.lift > 0 && !p.diving && (braking || (boost && p.y < 120))
  if (lift) --p.lift
  const climb = p.diving ? -10 : lift ? (braking ? -0.9 : 4) : -1.8
  p.vy = near(p.vy, climb, step * (p.bombTicks ? gravity : 16))
}
// The fixed hook survives a blocked sight line. The exposed segment
// bears on the near façade until the original hook is visible again.
export function lineGuide(p, anchor) {
  if (!anchor) return null
  const hit = {}
  if (clear(p, anchor, 1, hit) || !hit.h) return anchor
  hit.y = max(hit.y, min(hit.h, anchor.y))
  return hit
}

function swing(p, style, dx, dz, forward, mask, speed) {
  const rope = p.rope
  rope.age += step
  const guide = lineGuide(p, rope)
  const x = guide.x - p.x,
    y = guide.y - p.y,
    z = guide.z - p.z
  const dist = hypot(x, y, z)
  if (p.braking && p.brace) {
    // Opposing reels arrest lateral speed. Higher hooks take more of
    // the vertical load as the rider settles at the end of the stop.
    const left = lineGuide(p, p.brace)
    const leftSlope = (left.y - p.y) / max(0.1, span(p, left))
    const support = clamp(leftSlope + y / max(0.1, dist), 0, 1)
    // Feed line for a moment, then progressively load both reels. Keep
    // authority on the simulation clock, including on a held second tap.
    const load = min(1, rope.age / 0.36)
    const tension = 19 + style.brake * 0.28 + 22 * load
    approach(p, 0, 0, step * tension)
    // The opposing lines carry the rider's weight while descent slows.
    p.vy = near(p.vy, 0, step * (31 + 20 * support + 0.74 * Math.abs(p.vy)))
    rope.len = span(p, rope)
    return
  }
  if (dist < 0.1) return
  // The short grapple fires its winch once at latch. The heavy tendril
  // builds traction only as the elastic link stretches under load.
  const winch = p.k === 1 ? clamp((0.42 - rope.age) / 0.26, 0, 1) : 0
  const draw = p.k === 2 ? clamp(rope.age / 0.26, 0.35, 1) : 1 + winch * 0.56
  const reel =
    (forward > 0 || mask & key.Sprint ? style.reel * draw : 14 * winch) * speed
  const force =
    style.turn * step * (mask & key.Sprint ? 1.35 : 1) * (1 + winch * 0.6)
  p.vx += dx * force
  p.vz += dz * force
  limit(p, style.swing * speed)
  // Pay out at the bend instead of applying a large impulse as a new
  // obstacle enters the line. Only the visible segment acts on the rider.
  const hidden = guide === rope ? 0 : span(guide, rope)
  const paid = hidden ? max(dist, rope.len - hidden) : rope.len
  const minLength = p.k === 1 ? 3.6 : 6
  const length = max(min(paid, minLength), min(paid, dist + 0.38) - reel * step)
  rope.len = hidden + length
  const rx = x - p.vx * step,
    ry = y - p.vy * step,
    rz = z - p.vz * step
  const after = hypot(rx, ry, rz)
  if (after > length) {
    const stretch = after - length
    let pull = stretch / step
    const elastic = p.k === 2
    if (elastic) {
      const rate = -(p.vx * rx + p.vy * ry + p.vz * rz) / after + reel
      // A damped spring permits two metres of give before the hard stop.
      // Damping acts relative to the reel so the first catch feels heavy.
      pull = max(0, (stretch - 2) / step, (stretch * 118 + rate * 8) * step)
    }
    const correction = pull / after
    p.vx += rx * correction
    p.vy += ry * correction
    p.vz += rz * correction
    // Remove any residual outward velocity even on a very tight arc.
    const outward = -(p.vx * rx + p.vy * ry + p.vz * rz) / (after * after)
    if (!elastic && outward > 0) {
      p.vx += rx * outward
      p.vy += ry * outward
      p.vz += rz * outward
    }
    limit(p, style.swing * speed)
    p.vy = clamp(p.vy, -60, 28)
    // The motor pays out if the rider hits their speed limit.
    rope.len = max(
      rope.len,
      hidden +
        hypot(x - p.vx * step, y - p.vy * step, z - p.vz * step) -
        (elastic ? 2 : 0),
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
    detach(p)
  }
  if (p.zipCooldown) --p.zipCooldown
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
  if (canAct)
    travel(p, mask, tap, release, yaw, input.pitch || 0, style, dx, dz)
  const casting = p.travelTicks || p.castQueued
  // Keep the dive catch on single casts. A brake bleeds off descent
  // through the windup so a vertical dive also has a visible stopping arc.
  if (casting && p.vy < -0.8)
    p.vy = p.braking ? near(p.vy, -0.8, (gravity + 58) * step) : -0.8
  if (p.ledge) {
    // A combat turn between catch and step must not redirect the landing.
    const facing = atan2(p.ledge.x - p.x, p.z - p.ledge.z)
    const landing = roofStep(p.ledge, facing)
    detach(p)
    if (landing) {
      p.x = landing.x
      p.z = landing.z
      p.y = landing.y
      p.ground = true
      p.wall = p.preventGrab = false
      return
    }
  }
  if (
    (active & key.Climb || p.preventGrab) &&
    !casting &&
    !p.zipTicks &&
    !p.rope &&
    !p.gliding
  ) {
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
    !p.bombTicks &&
    !casting &&
    !p.zipTicks &&
    !p.rope &&
    !p.ground &&
    (!p.gliding || p.diving || !!(tap & key.Ctrl))
  const incomingY = p.vy
  if (
    !p.gliding &&
    !(p.braking && p.rope) &&
    ((!p.ground && !p.swimming) || p.vy > 0)
  ) {
    p.vy = max(
      -60,
      p.vy -
        step * gravity * (p.diving ? 2.3 : p.jumpTicks && p.vy > 0 ? 0.61 : 1),
    )
  }
  if (p.gliding) ride(p, style, dx, dz, forward, active, speed)
  else if (p.rope) swing(p, style, dx, dz, forward, active, speed)
  else if (p.zipTicks) {
    // Quick draw, accelerating haul, then a controlled release. Keep the
    // sampled heading and low ballistic arc even if the camera turns.
    const elapsed = zipDuration - p.zipTicks
    const coast = max(0, 6 - p.zipTicks) / 5
    const pace = ((p.k === 1 ? 29 : p.k === 2 ? 25 : 28) - 9 * coast) * speed
    const force = elapsed < 5 ? 3.5 + elapsed * 0.4 : 2.3
    // A side hook can bend the middle of the path by at most six
    // degrees. The takeoff and exit heading belong to the player.
    let heading = p.travelYaw
    if (p.pending && elapsed && p.zipTicks > 1) {
      const x = p.pending.x - p.x,
        z = p.pending.z - p.z
      const lateral =
        (x * cos(heading) + z * sin(heading)) / max(1, hypot(x, z))
      heading += 0.1 * lateral * sin((Math.PI * elapsed) / (zipDuration - 1))
    }
    approach(p, sin(heading) * pace, -cos(heading) * pace, force)
  } else if (!locked) {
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
      approach(p, dx * top, dz * top, style.turn * step)
    } else approach(p, 0, 0, 2 * step)
  } else if (p.stun && p.ground) approach(p, 0, 0, 18 * step)
  if (!p.gliding && !locked && hypot(p.vx, p.vz) > 0.2)
    p.yaw = atan2(p.vx, -p.vz)
  limit(p, 29)
  move(p, dx, dz, active, style, incomingY)
}
