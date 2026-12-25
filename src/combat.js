import { clear, floor } from './island.js'
import {
  moveByCode,
  actionDuration,
  contactTime,
  comboWindow,
  buttons as key,
} from './fighters.js'
import { intercept, absorb } from './discovery.js'
import { detach } from './motion.js'

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const angle = (a, b) => Math.atan2(b.x - a.x, a.z - b.z)
export const friendly = (a, b) =>
  a.id === b.id ||
  a.owner === b.id ||
  b.owner === a.id ||
  (a.owner >= 0 && a.owner === b.owner)
const travel = key.Space | key.Shift | key.Brake
const attacks = key.M | key.N | key.B
const tick = 1 / 30
const live = (a, b) => b?.hp > 0 && !b.trip && !friendly(a, b)
const visible = (p, q) => clear(p, { ...q, y: q.y + 0.85 }, 0.85)
// Use the same attack range and cover rules for the HUD and simulation.
// A lost opponent must not leave a marker following them through a roof.
export function focusedOpponent(g, p) {
  if (!p?.hp || !p.window || p.focus < 0) return null
  const q = g.actors[p.focus],
    m = moveByCode(p.k, p.combo)
  if (!m || !live(p, q)) return null
  const reach =
    p.attack?.reach ??
    (p.flame &&
    m.code.endsWith('N') &&
    m.action !== 7 &&
    !m.code.startsWith('g')
      ? 24
      : m.reach)
  return dist(p, q) <= reach + 2 && visible(p, q) ? q : null
}
const direction = (mask, yaw) => {
  const side = Number(!!(mask & key.D)) - Number(!!(mask & key.A))
  const forward = Number(!!(mask & key.W)) - Number(!!(mask & key.S))
  return yaw + Math.atan2(side, forward)
}
export function combatState() {
  return {
    action: 0,
    anim: 0,
    lock: 0,
    stun: 0,
    inv: 0,
    cd: 0,
    combo: '',
    window: 0,
    hit: 0,
    focus: -1,
    grip: -1,
    grippedBy: -1,
    gripUntil: 0,
    stunCap: 0,
    immuneUntil: 0,
    counterUntil: 0,
    counterTarget: -1,
    queued: null,
    attack: null,
    confirmed: false,
    pursuit: false,
    serial: 0,
    aimMask: 0,
    actionYaw: 0,
  }
}
export function releaseGrip(g, p) {
  const other = g.actors[p.grip >= 0 ? p.grip : p.grippedBy]
  if (!other) return
  const holder = p.grip >= 0 ? p : other
  if (other.grippedBy === p.id || other.grip === p.id) {
    p.grip = p.grippedBy = other.grip = other.grippedBy = -1
    holder.gripUntil = 0
    g.event('release', holder, holder === p ? other : p)
  }
}
function clearChain(p) {
  p.focus = -1
  p.confirmed = p.pursuit = false
  p.window = 0
  p.combo = ''
}
function interrupt(g, p) {
  releaseGrip(g, p)
  detach(p)
  clearChain(p)
  p.attack = null
  p.anim = p.lock = p.action = p.counterUntil = 0
  if (!p.queued?.recovery) p.queued = null
}
function target(g, p, reach, aim, redirect, force) {
  if (force !== undefined) return g.actors[force]
  const prior = g.actors[p.focus]
  if (
    !redirect &&
    p.window &&
    live(p, prior) &&
    dist(p, prior) <= reach + 2 &&
    visible(p, prior)
  )
    return prior
  let chosen,
    best = Infinity
  for (const q of g.actors) {
    if (!live(p, q)) continue
    const d = dist(p, q)
    if (d > reach + 1.4) continue
    const alignment = Math.cos(angle(p, q) - aim)
    if (alignment < -0.35 && d > 1.65) continue
    const score =
      d / reach + (1 - alignment) * 1.15 + (q.hench && !p.hench ? 0.32 : 0)
    if (score < best && visible(p, q)) {
      best = score
      chosen = q
    }
  }
  return chosen
}
function route(g, p, i) {
  const { mask, tap } = i
  const k = tap & key.M ? 'M' : 'N'
  if (p.grip >= 0) return 'gN' + (k === 'N' && mask & key.S ? 'd' : '') + k
  if (p.counterUntil > g.tick) return 'c' + k
  if (p.confirmed && p.window) {
    const next = p.combo + (p.combo === 'MN' && p.pursuit ? 'J' : '') + k
    if (p.combo !== 'gN' && moveByCode(p.k, next)) return next
  }
  if (k === 'N' && mask & key.S) return 'gN'
  return (
    (p.ledge || p.climbing
      ? 'w'
      : p.rope || p.gliding
        ? 't'
        : p.ground || p.swimming
          ? ''
          : 'a') + k
  )
}
function dodge(g, p, i) {
  if (p.cd || p.grip >= 0) return
  clearChain(p)
  p.action = 8
  p.anim = actionDuration(8)
  p.lock = 7 * tick
  p.cd = 21 * tick
  p.inv = 5 * tick
  p.evadeAt = g.tick
  p.attack = null
  const heading = i.mask & 15 ? direction(i.mask, i.yaw) : i.yaw + Math.PI / 2
  p.vx = Math.sin(heading) * 10
  p.vz = -Math.cos(heading) * 10
  p.yaw = i.yaw
  g.event('dodge', p)
}
function begin(g, p, i) {
  if (i.tap & key.B) {
    dodge(g, p, i)
    return
  }
  const code = route(g, p, i)
  const m = moveByCode(p.k, code)
  if (!m) return
  const grip = p.grip >= 0
  const counter = p.counterUntil > g.tick
  const redirect = !!(i.mask & 15) && (i.mask & 15) !== p.aimMask
  const aim = code === 'gN' ? i.yaw : direction(i.mask, i.yaw)
  const reach =
    p.flame && code.endsWith('N') && !grip && m.action !== 7 ? 24 : m.reach
  // A buffered follow-up belongs to its confirmed target. If the opponent
  // disappears during recovery, only a fresh direction may select another.
  if (i.dependsOn && i.focus >= 0 && !redirect && !grip && !counter) {
    const prior = g.actors[i.focus]
    if (!live(p, prior) || dist(p, prior) > reach + 2 || !visible(p, prior)) {
      clearChain(p)
      return
    }
  }
  const q = target(
    g,
    p,
    reach,
    aim,
    redirect,
    grip ? p.grip : counter ? p.counterTarget : undefined,
  )
  if (grip && (!q || p.gripUntil <= g.tick)) return
  if (!grip && i.dependsOn && i.dependsOn !== p.serial) return
  p.counterUntil = 0
  p.combo = code
  p.confirmed = false
  p.window = comboWindow
  p.aimMask = i.mask & 15
  p.focus = q?.id ?? -1
  p.action = m.action
  p.anim = actionDuration(m.action, code, p.k)
  const delay = Math.round(30 * contactTime(m.action, code, p.k))
  p.lock = (delay + 3) * tick
  p.actionYaw = q ? angle(p, q) : aim
  p.yaw = p.actionYaw
  p.attack = {
    move: m,
    when: g.tick + delay,
    target: p.focus,
    serial: ++p.serial,
    reach,
    heading: aim,
    grip,
    flame: reach !== m.reach,
    started: g.tick,
  }
  if (code.startsWith('w') && m.action === 11) {
    detach(p)
    p.vy = 4
  }
  if (
    q &&
    m.action !== 6 &&
    !grip &&
    !p.rope &&
    !p.gliding &&
    dist(p, q) > 1.8
  ) {
    const speed = Math.min(8, ((dist(p, q) - 1.55) * 30) / delay)
    p.vx = Math.sin(p.actionYaw) * speed
    p.vz = -Math.cos(p.actionYaw) * speed
  }
  g.event('swingStart', p, q || p, m.id, code)
}
export function advanceCombat(p) {
  for (const k of ['anim', 'lock', 'hit', 'window', 'stun', 'inv', 'cd']) {
    p[k] = p[k] < tick + 1e-7 ? 0 : p[k] - tick
  }
  if (!p.anim) p.action = 0
  if (!p.window) clearChain(p)
}
export function prepare(g, p, input) {
  advanceCombat(p)
  if (
    p.grip >= 0 &&
    (!g.actors[p.grip]?.hp ||
      p.gripUntil <= g.tick ||
      !visible(p, g.actors[p.grip]))
  ) {
    releaseGrip(g, p)
    p.attack = null
    p.queued = null
    clearChain(p)
  }
  const i = { mask: 0, yaw: p.yaw, pitch: 0, release: 0, ...input }
  i.tap ??= i.mask & ~p.held
  i.release = input?.release ?? p.held & ~i.mask
  if (i.cancel) {
    p.queued = null
    return i
  }
  if (p.trip) return i
  const pressed = i.tap & (attacks | travel)
  if (p.queued && p.queued.expires < g.tick) p.queued = null
  // Releasing during stun cancels a reserved swing. A later press must
  // capture its own aim instead of reusing an obsolete recovery.
  if (p.queued?.recovery && p.queued.tap & key.Space && !(i.mask & key.Space))
    p.queued = null
  if (p.stun || p.grippedBy >= 0) {
    if (pressed && !p.queued)
      p.queued = {
        ...i,
        recovery: true,
        expires: Math.max(g.tick + 6, p.stunCap + 1),
      }
    return { ...i, tap: 0, release: 0 }
  }
  if (p.queued?.recovery) {
    const saved = p.queued
    p.queued = null
    i.tap = saved.tap
    i.mask = (i.mask & ~15) | (saved.mask & 15)
    i.release |= saved.release | (~i.mask & saved.tap & travel)
    i.yaw = saved.yaw
    i.pitch = saved.pitch
    // At the hard stun deadline all committed blows resolve first. This
    // preserves a single deliberate recast without granting damage immunity.
    if (g.tick === p.stunCap && i.tap & key.Space) {
      p.recast = { yaw: i.yaw, pitch: i.pitch, mask: i.mask }
      i.tap &= ~key.Space
    }
  }
  // Jump while swinging means zip. A plain jump following a confirmed
  // launcher still deliberately pursues the opponent.
  const zipIntent = !!((i.mask | i.tap) & key.Space)
  // A launch follow can be requested just before contact. A miss
  // cancels it so a failed launcher never becomes a jump on the ground.
  if (
    !zipIntent &&
    p.combo === 'MN' &&
    p.attack &&
    i.tap & key.Shift &&
    p.attack.when - g.tick <= 4
  ) {
    p.attack.pursue = true
    i.tap &= ~key.Shift
    i.release &= ~key.Shift
  }
  if (p.followAt === g.tick) {
    if (!zipIntent && p.combo === 'MN' && p.confirmed) i.tap |= key.Shift
    p.followAt = 0
  }
  if (
    !zipIntent &&
    p.combo === 'MN' &&
    p.confirmed &&
    !p.pursuit &&
    i.tap & key.Shift
  ) {
    const q = g.actors[p.focus]
    if (live(p, q) && dist(p, q) < 10 && visible(p, q)) {
      detach(p)
      p.pursuit = true
      p.ground = false
      p.vy = Math.max(11, Math.min(21, q.vy + Math.max(0, q.y - p.y) * 3.6))
      // Match the opponent's horizontal motion. Only close the part of
      // the gap outside arm's reach so pursuit never runs through them.
      const aim = angle(p, q)
      const close = Math.min(
        7,
        Math.max(0, Math.hypot(p.x - q.x, p.z - q.z) - 0.65) * 4,
      )
      p.vx = q.vx + close * Math.sin(aim)
      p.vz = q.vz - close * Math.cos(aim)
      p.charge = 0
      i.tap &= ~key.Shift
    }
  }
  if (p.queued && !p.lock) {
    const queued = p.queued
    p.queued = null
    if (!queued.dependsOn || (queued.dependsOn === p.serial && p.confirmed))
      begin(g, p, queued)
  } else if (i.tap & attacks) {
    if (!p.lock) begin(g, p, i)
    else if (!p.queued && p.lock <= 10 * tick + 1e-7) {
      p.queued = {
        ...i,
        focus: p.focus,
        dependsOn: p.attack || p.confirmed ? p.serial : 0,
        expires: g.tick + 10,
      }
    }
  }
  if (p.grip >= 0) return { ...i, mask: 0, tap: 0, release: 0 }
  return i
}
function valid(g, p, q, a) {
  if (!live(p, q) || dist(p, q) > a.reach || !visible(p, q)) return false
  if (
    a.grip &&
    (p.grip !== q.id || q.grippedBy !== p.id || g.tick >= p.gripUntil)
  )
    return false
  if (
    a.move.action === 7 &&
    (q.grippedBy >= 0 || p.grippedBy >= 0 || q.immuneUntil > g.tick)
  )
    return false
  return true
}
// Guard spends its remaining points on throws and other forced movement
// first. With multiple attackers, use the action and world-space positions
// for stable ordering regardless of the lobby join order.
function priority([p, q, a, primary]) {
  const kind = a.move.action
  const forced = [3, 4, 5, 6, 7, 9, 12, 14, 15].includes(kind)
  return (forced ? 100 : 0) + (primary ? 40 : 0) + a.move.damage
}
function orderHits(a, b) {
  const p = a[0],
    r = b[0]
  return (
    priority(b) - priority(a) ||
    a[2].move.id - b[2].move.id ||
    p.x - r.x ||
    p.z - r.z ||
    p.y - r.y ||
    p.k - r.k ||
    (p.name < r.name ? -1 : p.name > r.name ? 1 : 0) ||
    a[1].x - b[1].x ||
    a[1].z - b[1].z ||
    a[1].y - b[1].y
  )
}
// Freeze every contact before mutating actors. Two simultaneous finishers must
// still land if the first resolved hit interrupts or eliminates its opponent.
export function resolveContacts(g) {
  const contacts = []
  for (const p of g.actors) {
    const a = p.attack
    if (!a || a.when > g.tick || !p.hp) continue
    p.attack = null
    const q = g.actors[a.target]
    const m = a.move
    if (!valid(g, p, q, a)) {
      if (!q) intercept(g, p, a.reach)
      p.queued = null
      clearChain(p)
      if (a.grip) releaseGrip(g, p)
      continue
    }
    contacts.push([p, q, a, true])
    if (m.action === 12 || (p.k === 3 && m.action === 6) || a.flame) {
      for (const r of g.actors) {
        if (r === q || !live(p, r)) continue
        if (
          dist(m.action === 12 ? p : q, r) < (m.action === 12 ? 3.4 : 2.6) &&
          visible(p, r)
        )
          contacts.push([p, r, a, false])
      }
    }
  }
  if (contacts.length > 1) contacts.sort(orderHits)
  for (const [p, q, a, primary] of contacts) {
    if (!q.hp) continue
    if (q.inv > 0) {
      if (g.tick - q.evadeAt <= 4) {
        q.counterUntil = g.tick + 12
        q.counterTarget = p.id
        q.lock = 0
        g.event('counter', q, p)
      }
      if (primary && p.serial === a.serial) {
        clearChain(p)
        p.queued = null
      }
      continue
    }
    const m = a.move
    const damage = p.hench
      ? Math.max(2, Math.ceil(m.damage * 0.45))
      : (m.damage + (a.flame ? 4 : 0)) * (q.hench ? 2 : 1)
    const amount = absorb(g, p, q, primary ? damage : Math.ceil(damage * 0.6))
    if (!amount) {
      if (primary) {
        clearChain(p)
        p.queued = null
      }
      g.event('block', q, p)
      continue
    }
    if (primary && p.hp && p.combo === m.code) {
      p.confirmed = true
      if (a.pursue) p.followAt = g.tick + 1
      p.window = comboWindow
      g.event('combo', p, q, m.id, m.name)
    }
    interrupt(g, q)
    g.hurt(p, q, amount, true)
    if (!q.hp) continue
    if (q.stunCap <= g.tick && q.immuneUntil <= g.tick) {
      q.stunCap = g.tick + 20
      q.immuneUntil = q.stunCap + 8
    }
    const available = Math.max(0, q.stunCap - g.tick)
    const hold =
      m.action === 7 && p.hp && p.confirmed && primary && available >= 9
    const stunTicks = Math.min(
      available,
      hold ? 18 : m.action === 4 ? 9 : m.action === 5 ? 8 : 5,
    )
    q.stun = Math.max(q.stun, stunTicks * tick)
    if (hold) {
      p.grip = q.id
      q.grippedBy = p.id
      p.gripUntil = g.tick + stunTicks
      p.vx = p.vz = q.vx = q.vz = 0
      g.event('grip', p, q)
      continue
    }
    const bearing = angle(p, q)
    const heading = m.action === 9 ? a.heading : bearing
    let away = 0
    if (m.action === 4) {
      q.vy = 19
      q.ground = false
      away = 1.6
    } else if (m.action === 9) {
      q.vy = m.code === 'gNdN' ? -17 : 6
      q.ground = false
      away = m.code === 'gNdN' ? 3 : 16
    } else if (m.action === 5 || m.action === 15) {
      q.vy = -21
      away = 3
      if (m.action === 15 && !p.ground && p.hp) p.vy = -15
    } else if (m.action === 6) {
      away =
        p.k === 3 || a.flame
          ? 6
          : -Math.min(20, Math.max(0, dist(p, q) - 1.7) * 5)
      if (p.k === 3 || a.flame) g.event('bomb', p, q)
    } else if (m.action === 11 && p.hp) {
      const flank = bearing + Math.PI / 2
      const x = q.x + Math.sin(flank) * 1.3,
        z = q.z - Math.cos(flank) * 1.3
      if (floor(x, z) <= p.y + 0.15 && visible(p, { x, y: p.y, z })) {
        p.vx = (x - p.x) * 4
        p.vz = (z - p.z) * 4
      }
    } else if ([3, 12, 14].includes(m.action))
      away =
        m.code === 'tM'
          ? Math.min(13, Math.hypot(p.vx, p.vz) * 0.48)
          : m.code.length >= 3
            ? 8
            : 2
    if (
      !q.ground &&
      m.action !== 4 &&
      m.action !== 5 &&
      m.action !== 9 &&
      m.action !== 15
    ) {
      q.vy = Math.max(q.vy, 4)
      if (!p.ground && !p.rope && !p.gliding && p.hp) p.vy = Math.max(p.vy, 3)
    }
    q.vx = Math.sin(heading) * away
    q.vz = -Math.cos(heading) * away
    if (primary && p.pursuit && p.hp && m.action !== 15 && m.action !== 5) {
      p.vx = q.vx
      p.vz = q.vz
    }
  }
}

// Closing footwork runs during preparation. Never move through a wall, onto
// another roof or out of an active arc to force contact.
export function approach(g, p) {
  const a = p.attack,
    q = g.actors[a.target]
  if (!live(p, q) || p.rope || p.gliding || p.climbing || p.ledge || a.grip)
    return
  const face = angle(p, q)
  p.yaw = face
  if (a.move.action === 6 || a.flame || p.stun || !visible(p, q)) return
  const d = Math.hypot(q.x - p.x, q.z - p.z)
  if (d > a.reach + 1) return
  if (d <= 0.58) {
    if (p.ground || p.pursuit) {
      p.vx = q.vx
      p.vz = q.vz
    }
    return
  }
  const distance = Math.min(0.78, (d - 0.57) / Math.max(1, a.when - g.tick + 1))
  const x = p.x + Math.sin(face) * distance,
    z = p.z - Math.cos(face) * distance
  const y = floor(x, z, 0.2)
  if (y > p.y + 0.04 || (p.ground && y < p.y - 0.15)) return
  p.x = x
  p.z = z
  if (d - distance < 0.72) {
    p.vx = q.vx
    p.vz = q.vz
  }
}
