import {
  spawnLots as blocks,
  start,
  battery,
  liberty,
  torch,
  dice,
  chooseAnchor,
  floor,
  land,
  lot,
  bounds,
  clear,
  clamp,
} from './island.js'
import {
  createCityEvents,
  visit,
  trigger,
  intercept,
  absorb,
  marks,
  tracked,
} from './discovery.js'
import {
  heroes,
  fighterMove,
  buttons,
  actionDuration,
  comboWindow,
} from './fighters.js'
const { sin, cos, hypot, min, max, atan2, round } = Math
export const dt = 1 / 30,
  DURATION = 230
const gravity = 46,
  topSpeed = 23,
  radius = 0.22,
  supportRadius = 0.21
export const dist = (p, q) => hypot(p.x - q.x, p.y - q.y, p.z - q.z)
export const angle = (p, q) => atan2(q.x - p.x, p.z - q.z)
export const friendly = (a, b) =>
  a.id === b.id ||
  a.id === b.owner ||
  a.owner === b.id ||
  (a.owner >= 0 && a.owner === b.owner)
export function canRecruit(p, q) {
  return (
    q.hench &&
    !q.hp &&
    q.downBy === p.id &&
    p.hp &&
    !p.bot &&
    dist(q, p) < 15 &&
    clear(p, { ...q, y: q.y + 0.55 }, 0.75)
  )
}
// This is also used by the HUD. A nearby ride or recruit takes precedence
// over spending a carried charge, including on the authoritative server.
export function interaction(p, actors) {
  if (dist(p, battery) < 12) return 'outbound'
  if (dist(p, liberty) < 12 || dist(p, torch) < 8) return 'return'
  if (actors.some((q) => canRecruit(p, q))) return 'recruit'
  if (p.item) return 'power'
  return ''
}
export function releaseCrew(actors, id) {
  for (const a of actors) {
    if (a.owner === id) {
      a.owner = -1
      a.brain = 0
    }
    if (a.downBy === id) a.downBy = -1
  }
}
export function actor(id, name, k, b, bot = false, hench = false) {
  return {
    id,
    name,
    k,
    bot,
    hench,
    owner: -1,
    downBy: -1,
    gate: 0,
    lane: 0,
    item: 0,
    boost: 0,
    until: 0,
    uses: 0,
    x: b.x,
    y: b.h,
    z: b.z,
    yaw: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    hp: hench ? 42 : heroes[k].hp,
    energy: 40,
    ground: true,
    wall: false,
    climbing: false,
    swimming: false,
    focus: -1,
    rope: null,
    held: 0,
    action: 0,
    anim: 0,
    lock: 0,
    stun: 0,
    inv: 0,
    cd: 0,
    combo: '',
    window: 0,
    kills: 0,
    damage: 0,
    buffer: 0,
    delay: 0,
    hit: 0,
    air: 1,
    casts: 0,
    brain: 0,
    target: -1,
    castDelay: 0,
    footing: 0,
  }
}
const rivals = [
  'Echo',
  'Vandal',
  'Noon',
  'Kite',
  'Glitch',
  'Onyx',
  'Drift',
  'Clutch',
  'Wisp',
  'Jinx',
]
export class Arena {
  constructor(players = [], mode = 'royale', seed = 421, fill = true) {
    this.mode = mode
    this.random = dice(seed)
    this.t = 0
    this.tick = 0
    this.actors = []
    this.events = []
    this.done = false
    this.winner = -1

    const occupied = new Set([start])
    const spawn = (range) => {
      let b
      do b = blocks[Math.floor(this.random() * blocks.length)]
      while (!b.h || occupied.has(b) || hypot(b.x, b.z) > range)
      occupied.add(b)
      return b
    }
    this.ring = { x: 0, z: -575, r: 2574 }
    this.finish = {
      x: Math.round(this.random() * 4 - 2) * 54,
      z: Math.round(this.random() * 6 - 3) * 54,
    }
    for (
      let i = 0;
      i < (mode === 'roam' ? 1 : fill ? 10 : players.length);
      i++
    ) {
      const user = players[i],
        b = i === 0 ? start : spawn(370)
      const a = actor(i, user?.name || rivals[i], user?.k ?? i % 4, b, !user)
      if (i) a.yaw = angle(a, this.ring)
      this.actors.push(a)
    }
    // Every human gets a nearby recruit, including the last person to join.
    if (mode !== 'roam')
      for (let j = 0; j < 15; j++) {
        const leader = j < players.length ? this.actors[j] : null,
          b = leader ? { ...leader, h: leader.y } : spawn(490)
        const a = actor(
          this.actors.length,
          'Bandit ' + (j + 1),
          j % 3,
          b,
          true,
          true,
        )
        if (leader)
          for (let i = 0; i < 12; i++) {
            const heading = leader.yaw + 0.45 + i * 2.4,
              reach = 4 - i * 0.18
            const x = leader.x + sin(heading) * reach,
              z = leader.z - cos(heading) * reach
            if (floor(x, z, radius) === a.y) {
              a.x = x
              a.z = z
              break
            }
          }
        this.actors.push(a)
      }
    this.jobs = createCityEvents(this, seed)
    this.tracking = 'race'
  }
  event(type, a, b = a, value = 0, label = '') {
    this.events.push({ type, a: a.id, b: b.id, value, label })
  }
  hurt(p, q, amount) {
    if (!q.hp || (q.inv > 0 && p !== q)) return
    const hit = min(q.hp, absorb(this, p, q, amount))
    q.hp -= hit
    q.hit = 0.14
    const credit = p.owner >= 0 ? this.actors[p.owner] : p
    if (p !== q) {
      credit.damage += hit
      this.event('hit', p, q, hit)
    }
    if (q.hp <= 0) {
      q.hp = 0
      q.rope = null
      q.place = this.actors.filter((a) => !a.hench && a.hp > 0).length + 1
      if (p !== q) {
        if (!q.hench) credit.kills++
        credit.hp = min(credit.hench ? 42 : heroes[credit.k].hp, credit.hp + 16)
        credit.energy = min(100, credit.energy + 25)
      }
      if (q.hench) {
        q.owner = -1
        q.downBy = p !== q && !p.hench && !p.bot && p.hp ? p.id : -1
        q.combo = ''
        q.vx =
          q.vy =
          q.vz =
          q.action =
          q.hit =
          q.anim =
          q.stun =
          q.lock =
          q.held =
          q.buffer =
          q.delay =
            0
      }
      releaseCrew(this.actors, q.id)
      this.event('ko', credit, q)
    }
  }
  strike(p, key) {
    const special = key === 'Q',
      fire = p.flame && key === 'C',
      bomb = fire || (p.k === 3 && (special || key === 'C')),
      hero = heroes[p.k]
    if (special && p.energy < 100) return
    const [seq, dmg, up, push, range, type] = special
      ? ['', 26, 14, 20, 26, 7]
      : fighterMove(p.k, p.combo, key)
    // An ordinary attack never lifts a standing fighter. Once an explicit
    // launcher connects, the follow-ups can continue the aerial string.
    const launches = key === 'X' && up > 0 && (type === 4 || type === 3)
    const aerial = !p.ground && !p.swimming && seq.includes('X')
    const planted = !launches && !aerial
    const phase = p.k === 1 && (special || ['ZX', 'CZ', 'XZX'].includes(seq))
    const speed = hypot(p.vx, p.vz)
    const multi =
      special || fire || (p.k === 3 && seq === 'XZZX')
        ? 3
        : p.k === 2 && seq === 'ZZZ'
          ? 2
          : 1
    const targets = this.actors.filter(
      (q) =>
        q.hp > 0 &&
        !friendly(p, q) &&
        !q.trip &&
        (!p.ground ||
          launches ||
          special ||
          bomb ||
          type === 6 ||
          Math.abs(p.y - q.y) < 3) &&
        dist(p, q) < (bomb ? 42 : range) &&
        clear(p, { ...q, y: q.y + 0.55 }, 0.75),
    )
    // Keep a launched or phased-through opponent in the string even
    // when a nearer fighter briefly crosses our path.
    const cost = (q) =>
      dist(p, q) *
      (1.4 - 0.65 * cos(angle(p, q) - p.yaw)) *
      (q.hench ? 1.45 : 1) *
      (p.window && q.id === p.focus ? 0.23 : 1)
    targets.sort((a, b) => cost(a) - cost(b))
    p.action = type
    p.anim = actionDuration(type, seq)
    p.lock = p.hench
      ? 1.14
      : p.bot
        ? 0.78
        : type === 7
          ? 0.52
          : type === 5
            ? 0.38
            : 0.215
    p.combo = seq
    p.window = comboWindow
    if (special) {
      p.energy = 0
      p.inv = p.k === 1 ? 1.45 : 0.54
      this.event('power', p, p, 0, hero.skill)
    }
    if (!targets.length) {
      intercept(this, p, bomb ? 42 : range)
      return
    }
    p.rope = null
    const first = targets[0]
    p.focus = first.id
    p.yaw = angle(p, first)
    if (first.inv > 0) {
      // A well-timed dodge opens a short counter window. Late dodges still evade.
      if (first.action === 8 && first.inv > 0.16) {
        p.stun = 0.34
        p.combo = ''
        first.energy = min(100, first.energy + 18)
        this.event('counter', first, p)
      }
      return
    }
    if (!bomb && ((!special && type !== 6) || (special && p.k !== 2))) {
      const gap = phase ? -1.05 : 0.88
      const nx = first.x - sin(p.yaw) * gap,
        nz = first.z + cos(p.yaw) * gap
      const support = floor(nx, nz, supportRadius)
      if (
        support <= first.y + 0.2 &&
        (!p.ground || launches || support === p.y)
      ) {
        p.x = nx
        p.z = nz
        if (!planted) p.y = first.y
      }
      if (gap < 0) p.yaw = angle(p, first)
      if (p.k === 1 && (phase || seq === 'ZXX')) p.inv = max(p.inv, 0.21)
      p.vx = p.vz = 0
      p.vy = planted ? min(0, p.vy) : up > 7 ? up - 0.6 : up < 0 ? -16 : up
    }
    for (const q of targets.slice(0, multi)) {
      if (q.inv) continue
      if (special && p.k === 0 && q !== first) {
        // Chain only across a visible path rather than crossing an entire city block.
        if (dist(p, q) > 28 || !clear(p, { ...q, y: q.y + 0.55 }, 0.75))
          continue
        const direction = angle(p, q),
          x = q.x - sin(direction) * 0.9,
          z = q.z + cos(direction) * 0.9
        const support = floor(x, z, supportRadius)
        if (support <= q.y && (!p.ground || support === p.y)) {
          p.x = x
          if (!p.ground) p.y = min(p.y, q.y)
          p.z = z
          p.yaw = direction
        }
      }
      const a = angle(p, q)
      let mag = push + (p.k === 0 && seq === 'ZZZ' ? min(12, speed * 0.28) : 0)
      // A grounded jab string staggers a recruitable bandit by at most
      // one body length. Leave room for the stun and braking distance.
      if (q.hench && q.ground && key === 'Z') {
        mag = min(3.2, mag)
        const endX = q.x + sin(a) * mag * 0.35
        const endZ = q.z - cos(a) * mag * 0.35
        if (floor(endX, endZ, supportRadius) < q.y) mag = 0
      }
      q.vx = sin(a) * mag
      q.vz = -cos(a) * mag
      q.vy = launches || (aerial && !q.ground) ? up : min(0, q.vy)
      q.rope = null
      q.stun = p.hench ? 0.14 : 0.2
      if (bomb) {
        q.vx = sin(a) * 22
        q.vz = -cos(a) * 22
        this.event('bomb', p, q)
      } else if (type === 6 || (special && p.k === 2)) {
        // Vary the pull time with distance to avoid overshooting at point-blank range.
        const d = dist(p, q),
          duration = clamp(d / topSpeed, 0.16, 1.05),
          strength = max(0, 1 - 0.95 / max(1, d)) / duration
        q.vx = (p.x - q.x) * strength
        q.vz = (p.z - q.z) * strength
        // Pull across the ground without adding a ballistic hop.
        q.vy = q.ground ? 0 : (p.y - q.y) * strength + gravity * duration * 0.5
        q.stun = duration
      }
      this.hurt(
        p,
        q,
        round(
          (fire ? 18 : dmg) * hero.power * (p.hench ? 0.37 : p.bot ? 0.55 : 1),
        ),
      )
      if (!p.hench && p.k === 2 && (special || type === 5))
        p.hp = min(hero.hp, p.hp + (special ? 12 : 6))
      if (!special || p.k === 0) p.energy = min(100, p.energy + 12)
    }
    if (!special) this.event('combo', p, first, 0, seq)
  }
  ai(p) {
    const owner = this.actors[p.owner],
      r = this.ring
    if (--p.brain <= 0) {
      p.brain = 5 + round(this.random() * 5)
      let best = p.hench ? 36 : 1e6
      p.target = -1
      for (const q of this.actors) {
        if (!q.hp || friendly(p, q) || (q.hench && q.owner < 0)) continue
        const cost = dist(p, q) * (q.hench ? 1.7 : 1)
        if (cost < best) {
          p.target = q.id
          best = cost
        }
      }
    }
    let q = this.actors[p.target]
    if (!q?.hp || friendly(p, q)) q = null
    if (owner && (!q || dist(p, owner) > 45)) q = owner
    if (p.hench && !owner && this.t < 8) return { mask: 0, yaw: p.yaw }
    if (
      owner &&
      p.ground &&
      dist(p, owner) > 150 &&
      floor(owner.x, owner.z) < owner.y + 1
    ) {
      // Regroup lagging crew after a long crossing. Never teleport into melee range of an enemy.
      const safe = this.actors.every(
        (a) => !a.hp || friendly(a, p) || dist(a, owner) > 32,
      )
      if (safe) {
        p.x = owner.x
        p.z = owner.z
        p.y = owner.y + 4
        p.rope = null
        p.ground = false
      }
    }
    if (!p.hench && p.item && (!q || dist(p, q) < 40 || p.item === 1))
      trigger(this, p)
    if (!p.hench && !p.item && !p.boost && (!q || dist(p, q) > 55)) {
      if (p.brain === 5 || !p.goal || this.tick % 15 === p.id) {
        const options = marks(this, p).filter(
          (m) => m.kind !== 'fort' || !m.left,
        )
        const aim = tracked(this, p, options)
        p.goal =
          options.find((m) => m.kind === 'cache' && dist(p, m) < 26) || aim
      }
      if (p.goal && dist(p, p.goal) < 180) q = p.goal
    }
    if (!q && p.hench) return { mask: 0, yaw: p.yaw }
    const danger = hypot(p.x - r.x, p.z - r.z) > r.r - 12
    if (danger || !q) q = { ...r, y: 0 }
    const d = dist(p, q),
      yaw = angle(p, q),
      attack = (q.hp && q !== owner) || (q.kind === 'drone' && !q.dropped)
    let mask = d > (q === owner ? 6 : 2.2) ? 1 : 0
    const tick = this.tick + p.id * 11
    const horizontal = hypot(q.x - p.x, q.z - p.z)
    // Drop to enemies on lower levels instead of hovering over their rooftops.
    if (p.y > q.y + 12 && horizontal < 32) {
      mask = 4096
      if (p.ground || horizontal > 6) mask |= 1
      if (p.ground && tick % 16 === 0) mask |= 32
    } else {
      if (d > 25 && (!p.hench || owner) && tick % 52 < 32 && p.y < q.y + 14)
        mask |= 16
      if ((q.y - p.y > 3 || p.wall || d > 38) && tick % 28 === 0) mask |= 32
    }
    if ((p.wall || p.climbing) && mask & 1)
      mask = (mask & ~(buttons.Space | buttons.Shift)) | buttons.Climb
    if (p.hench && !owner && d > 20) mask = 0
    if (!p.hench && attack && !danger) {
      // Attack in waves, then circle to give an opponent a chance to respond.
      if (d < 16 && tick % 124 > 88)
        return { yaw, mask: (p.id % 2 ? 4 : 8) | (d < 7 ? 2 : 0) }
      if (p.ground && d < 60 && d > 15 && tick % 77 < 11)
        mask |= p.id % 2 ? 4 : 8
    }
    if (
      attack &&
      d < 12 &&
      !p.hench &&
      !p.cd &&
      q.action &&
      this.random() < 0.045
    )
      mask |= 2048 | 4
    else if (
      attack &&
      d < (p.hench ? 6 : 15) &&
      !p.lock &&
      this.random() < 0.21
    )
      mask |=
        p.energy >= 100 && !p.hench ? 1024 : this.random() < 0.65 ? 64 : 128
    else if (attack && !p.hench && d >= 15 && d < 34 && this.random() < 0.055)
      mask |= 256
    return { mask, yaw }
  }
  step(inputs = []) {
    if (this.done) return
    this.tick++
    this.t = this.tick * dt
    this.events.length = 0
    const f = clamp((this.t - 30) / (DURATION - 30), 0, 1)
    if (this.mode !== 'roam')
      this.ring = {
        x: this.finish.x * f,
        z: -575 * (1 - f) ** 3 + this.finish.z * f,
        r: 2570 * (1 - f) ** 2.45 + 4,
      }
    for (const p of this.actors) {
      if (p.boost && (p.until <= this.tick || !p.hp)) {
        p.boost = p.uses = 0
        this.jobs.version++
      }
    }
    // Resolve defensive inputs together before resolving incoming strikes, regardless of join order.
    const orders = this.actors.map((p) => {
      if (!p.hp) {
        if (p.downBy >= 0) {
          const landing = floor(p.x, p.z, supportRadius)
          p.vy -= gravity * dt
          p.y = max(landing, p.y + p.vy * dt)
          if (p.y === landing) {
            p.vy = 0
            p.ground = true
          }
        }
        return null
      }
      let order = p.bot ? this.ai(p) : inputs[p.id] || { mask: 0, yaw: p.yaw }
      if (((order.mask & ~p.held) | (order.tap || 0)) & buttons.Use) {
        const action = interaction(p, this.actors)
        order = {
          ...order,
          tap:
            (order.tap || 0) |
            (action === 'power' ? buttons.R : action ? buttons.E : 0),
        }
      }
      if (
        !p.trip &&
        !p.stun &&
        ((order.mask & ~p.held) | (order.tap || 0)) & 8192
      )
        trigger(this, p)
      if (
        !p.trip &&
        !p.stun &&
        !p.cd &&
        !p.lock &&
        ((order.mask & ~p.held) | (order.tap || 0)) & 2048
      )
        dodge(p, order)
      return order
    })
    for (const p of this.actors) {
      if (!p.hp || !orders[p.id]) continue
      const input = orders[p.id]
      const tap = (input.mask & ~p.held) | (input.tap || 0)
      // Queue only a fresh press through recovery or a short stun.
      // Keeping a button down never produces another attack.
      if (!p.trip && tap & 1472 && (!(tap & buttons.Q) || p.energy >= 100)) {
        p.buffer = tap & 1472
        p.delay = 0.36
      }
      if (!p.stun && !p.trip) {
        if (tap & 512 && !p.hench) {
          const outbound = dist(p, battery) < 12
          if (outbound || dist(p, liberty) < 12 || dist(p, torch) < 8) {
            p.trip = outbound ? 1 : -1
            p.ferry = 0
            p.rope = null
            this.event('ferry', p, p, p.trip)
          } else {
            const free = this.actors
              .filter((a) => canRecruit(p, a))
              .sort((a, b) => dist(a, p) - dist(b, p))[0]
            if (free) {
              free.hp = 42
              free.downBy = -1
              free.target = -1
              free.owner = p.id
              free.brain = 0
              free.inv = 0.45
              this.event('join', p, free)
            }
          }
        }
        if (!p.trip && p.buffer && p.delay > 0 && !p.lock) {
          p.yaw = input.yaw
          this.strike(
            p,
            p.buffer & 1024
              ? 'Q'
              : p.buffer & 256
                ? 'C'
                : p.buffer & 128
                  ? 'X'
                  : 'Z',
          )
          p.buffer = 0
        }
      }
      integrate(p, input)
      visit(this, p)
      if (!p.flame && dist(p, torch) < 5) {
        p.flame = true
        p.energy = 100
        p.hp = heroes[p.k].hp
        this.event('flame', p)
      }
      if (
        this.mode !== 'roam' &&
        this.tick % 15 === 0 &&
        hypot(p.x - this.ring.x, p.z - this.ring.z) > this.ring.r
      )
        this.hurt(p, p, this.t > DURATION ? 20 : 5)
    }
    const alive = this.actors.filter((a) => !a.hench && a.hp > 0)
    if (this.mode !== 'roam' && (alive.length < 2 || this.t >= DURATION + 6)) {
      this.done = true
      this.winner =
        alive.sort((a, b) => b.hp - a.hp || b.damage - a.damage)[0]?.id ?? -1
    }
  }
}
function dodge(p, input) {
  const mask = input.mask,
    yaw = input.yaw
  const right = Number(!!(mask & 8)) - Number(!!(mask & 4)),
    forward = Number(!!(mask & 1)) - Number(!!(mask & 2))
  const heading = yaw + atan2(right, forward)
  p.inv = 0.29
  p.cd = p.k === 1 ? 0.86 : 1.16
  p.vx = sin(heading) * 23
  p.vz = -cos(heading) * 23
  p.vy = p.ground ? 0 : min(3, p.vy)
  p.yaw = yaw
  p.action = 8
  p.anim = 0.32
  p.rope = null
  p.lock = 0.12
}
// Use the closest point on the actual facade, including angled corners.
function faceWall(p, block, yaw) {
  let nearest = Infinity
  const points = block?.p
  if (!points) return yaw
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const x = points[i] - points[j],
      z = points[i + 1] - points[j + 1]
    const u = clamp(
      ((p.x - points[j]) * x + (p.z - points[j + 1]) * z) /
        (x * x + z * z || 1),
      0,
      1,
    )
    const dx = points[j] + x * u - p.x,
      dz = points[j + 1] + z * u - p.z
    const d = dx * dx + dz * dz
    if (d < nearest) {
      nearest = d
      yaw = atan2(dx, -dz)
    }
  }
  return yaw
}
export const waterline = -1.1
export function integrate(p, input) {
  if (p.trip) {
    p.ferry = Math.min(1, p.ferry + dt / 6)
    const a = p.trip > 0 ? battery : torch,
      b = p.trip > 0 ? torch : battery,
      f = p.ferry
    p.x = a.x + (b.x - a.x) * f
    p.z = a.z + (b.z - a.z) * f
    p.y = a.y + (b.y - a.y) * f + Math.sin(Math.PI * f) * 99
    p.vx = (b.x - a.x) / 6
    p.vy = 0
    p.vz = (b.z - a.z) / 6
    p.ground = p.climbing = p.swimming = p.wall = p.gliding = false
    p.held = input.mask
    if (f === 1) {
      p.trip = 0
      p.vx = p.vz = 0
    }
    return
  }
  const mask = p.stun ? 0 : input.mask,
    tap = p.stun ? 0 : (mask & ~p.held) | (input.tap || 0)
  const pressedSpace =
    ((input.mask & ~p.held) | (input.tap || 0)) & buttons.Space
  p.held = input.mask
  for (const k of [
    'inv',
    'lock',
    'anim',
    'stun',
    'cd',
    'window',
    'delay',
    'hit',
    'castDelay',
    'footing',
  ])
    p[k] = max(0, p[k] - dt)
  if (!p.window) {
    p.combo = ''
    p.focus = -1
  }
  if (!p.delay) p.buffer = 0
  if (!p.anim) p.action = 0
  const side = Number(!!(mask & 8)) - Number(!!(mask & 4)),
    gas = Number(!!(mask & 1)) - Number(!!(mask & 2))
  const yaw = input.yaw,
    s = sin(yaw),
    c = cos(yaw),
    dir = max(1, hypot(side, gas)),
    dx = (s * gas + c * side) / dir,
    dz = (-c * gas + s * side) / dir
  const rush = p.boost === 1 ? 1.15 : 1
  const speed = heroes[p.k].speed * (p.hench ? 0.72 : rush)
  const wasClimbing = p.climbing,
    wasFlying = !!p.rope || p.gliding
  const wantsClimb =
    !!(mask & buttons.Climb) &&
    !(mask & buttons.Space) &&
    gas > 0 &&
    !p.lock &&
    !p.stun
  // A press can wait briefly for the first reachable anchor during a dive
  // or attack recovery. Once it connects, only a new press can cast again.
  if (pressedSpace) {
    p.castDelay = 0.55
    p.rope = null
  }
  if (!(input.mask & buttons.Space) || wantsClimb) p.castDelay = 0
  const travel = !!(mask & buttons.Space) && !wantsClimb && !p.stun && !p.lock
  // Check for walls before takeoff so holding travel never scales a facade.
  const blocked =
    travel &&
    !wasFlying &&
    floor(p.x + s * 0.68, p.z - c * 0.68, radius) > max(0, p.y) + 0.08
  if (blocked) p.castDelay = 0
  if (wasClimbing && !wantsClimb && !p.action && !p.stun) p.vy = min(p.vy, 1.5)
  if (p.ground || p.wall || p.swimming) p.air = 1
  if (tap & 32 && p.air && !p.lock && !(wantsClimb && p.wall)) {
    p.rope = null
    if (p.ground || p.swimming) {
      p.vy = 18
      p.vx = p.vx * 0.4 + dx * 7 * speed
      p.vz = p.vz * 0.4 + dz * 7 * speed
    } else {
      p.vy = p.wall ? 17 : 9
      p.vx = p.vx * 0.3 + (side || gas ? dx : s) * 20 * speed
      p.vz = p.vz * 0.3 + (side || gas ? dz : -c) * 20 * speed
      if (!p.wall) p.air = 0
    }
    p.ground = false
  }
  if (tap & 2048 && !p.cd && !p.lock) dodge(p, input)
  p.gliding = p.k === 3 && travel && !blocked
  if (p.gliding) {
    const climbRate = mask & 4096 ? -10 : p.y > 145 ? -3 : 6
    p.vy =
      p.ground || p.swimming
        ? 18
        : p.vy + (climbRate - p.vy) * 0.13 + gravity * dt
    const heading = wasFlying && !pressedSpace ? p.yaw : yaw
    const cruise = gas < 0 ? 4 : gas ? 19 : 14
    const gx = side || gas > 0 ? dx : sin(heading)
    const gz = side || gas > 0 ? dz : -cos(heading)
    p.vx += (gx * cruise * rush - p.vx) * 0.14
    p.vz += (gz * cruise * rush - p.vz) * 0.14
    p.air = 1
  } else if (travel && !blocked) {
    if (!p.rope && p.castDelay > 0) {
      const a = chooseAnchor(p, yaw, side)
      if (a) {
        p.rope = { ...a, len: dist(a, p), age: 0 }
        p.castDelay = 0
        p.casts++
        p.air = 1
        // Convert dive momentum into forward speed at the bottom of a catch.
        const launch = 7 + clamp(-p.vy * 0.25, 0, 8)
        const dx = a.x - p.x,
          dz = a.z - p.z,
          reach = max(1, hypot(dx, dz))
        p.vy =
          p.ground || p.swimming
            ? 19
            : max(-5, p.vy * 0.68) + (launch * (a.y - p.y)) / p.rope.len
        p.vx += (s * 0.38 + (dx / reach) * 0.62) * launch * rush
        p.vz += (-c * 0.38 + (dz / reach) * 0.62) * launch * rush
      } else {
        if (p.ground && tap & buttons.Space) {
          p.vy = 16
          p.vx += s * 8
          p.vz -= c * 8
        }
      }
    }
  } else if (p.rope) {
    // Release preserves the tangent. Do not force a falling fighter upward.
    p.rope = null
    if (p.k === 0 && !p.bot) p.energy = min(100, p.energy + 2)
  }
  let r = p.rope
  if (r) {
    r.age += dt
    const len = dist(r, p) || 1
    // Take up slack as we approach the anchor. At the bottom the taut
    // line redirects velocity up the arc, conserving tangential momentum.
    const ax = (r.x - p.x) / len,
      ay = (r.y - p.y) / len,
      az = (r.z - p.z) / len
    const diving = mask & 4096
    const pull = 26 + 7 * max(0, 1 - r.age * 2) + max(0, len - r.len) * 28
    r.len = max(7, min(r.len, len + 0.18) - dt * (diving ? 0 : 2))
    const drive = gas < 0 ? 46 : 23
    p.vx += (ax * pull + dx * drive * rush) * dt
    p.vz += (az * pull + dz * drive * rush) * dt
    // A tensioned line supports some weight. During a dive apply full
    // gravity, except for the short catch that redirects the fall.
    const catchTime = r.age <= 0.25
    p.vy += (ay * pull + (diving && !catchTime ? 0 : gravity * 0.59)) * dt
    if (catchTime && diving) p.vy += (92 - gravity) * dt
    const cut = r.age > 0.15 && round(r.age / dt) % 4 === 0 && !clear(p, r)
    if (cut) p.rope = r = null
  } else if (p.swimming && !p.gliding && !p.stun && p.vy <= 0) {
    const pace = (mask & 16 ? 13 : 8) * speed
    p.vx += (dx * pace - p.vx) * 0.24
    p.vz += (dz * pace - p.vz) * 0.24
    if (hypot(p.vx, p.vz) > 0.6 && !p.action) p.yaw = atan2(p.vx, -p.vz)
  } else if (!p.stun && !p.gliding && p.action !== 8) {
    const reversing = dx * p.vx + dz * p.vz < -1
    const force = p.ground ? 14 : !gas && !side ? 1.38 : reversing ? 6.4 : 3.35,
      cap = p.ground ? 9.5 : 13.5
    p.vx += (dx * cap * speed - p.vx) * dt * force
    p.vz += (dz * cap * speed - p.vz) * dt * force
  }
  if (blocked && !side && gas >= 0) p.vx = p.vz = 0
  p.vy = clamp(p.vy - (mask & 4096 ? 92 : gravity) * dt, -62, 40)
  const factor = min(1, (topSpeed * rush) / max(1, hypot(p.vx, p.vz)))
  p.vx *= factor
  p.vz *= factor
  let x = p.x + p.vx * dt,
    y = p.y + p.vy * dt,
    z = p.z + p.vz * dt
  if (r) {
    const len = hypot(x - r.x, y - r.y, z - r.z)
    if (len > r.len) {
      const u = (x - r.x) / len,
        v = (y - r.y) / len,
        w = (z - r.z) / len,
        radial = max(0, p.vx * u + p.vy * v + p.vz * w)
      x = r.x + u * r.len
      y = r.y + v * r.len
      z = r.z + w * r.len
      p.vx -= u * radial
      p.vy -= v * radial
      p.vz -= w * radial
      const limit = min(1, (topSpeed * rush) / max(1, hypot(p.vx, p.vz)))
      p.vx *= limit
      p.vz *= limit
    }
  }
  p.wall = blocked
  p.climbing = p.swimming = false
  p.ground = false
  let facade
  // Subdivide fast horizontal movement so even thin buildings stop high-speed dashes.
  // Test both slide axes against the entire block index, including neighboring walls.
  const moveX = x - p.x,
    moveZ = z - p.z,
    steps = min(12, max(1, Math.ceil(hypot(moveX, moveZ) / 0.32)))
  x = p.x
  z = p.z
  const clearance = max(0, p.y, y) + 0.02
  let advanceX = moveX / steps,
    advanceZ = moveZ / steps
  for (let i = 0; i < steps; i++) {
    const nx = x + advanceX,
      nz = z + advanceZ
    const feet = max(0, p.y, p.y + ((y - p.y) * (i + 1)) / steps) + 0.02
    if (floor(nx, nz, radius) <= feet) {
      x = nx
      z = nz
      continue
    }
    p.wall = true
    if (wantsClimb) facade = lot(nx, nz, radius)
    if ((travel || wasFlying) && !blocked && !wantsClimb) break
    if (advanceX && floor(nx, z, radius) <= feet) {
      x = nx
      advanceZ = 0
      p.vz = 0
    } else if (advanceZ && floor(x, nz, radius) <= feet) {
      z = nz
      advanceX = 0
      p.vx = 0
    } else {
      p.vx = p.vz = 0
      break
    }
  }
  // Let a deliberate climb reach the last few centimeters after the
  // collision sweep. Normal walking and swinging never acquire this grip.
  if (wantsClimb && !facade) {
    const probe = lot(x + s * 0.38, z - c * 0.38, radius)
    if (probe && probe.h > clearance) {
      facade = probe
      p.wall = true
    }
  }
  if (p.wall && wantsClimb) {
    const inward = faceWall({ x, z }, facade, yaw)
    if (cos(inward - yaw) > 0.25) {
      const wallX = sin(inward),
        wallZ = -cos(inward)
      // Settle close enough for hands to make contact without crossing
      // the facade. Rely on the same radius as the body collision sweep.
      let near = 0,
        far = 0.38
      for (let i = 0; i < 5; i++) {
        const f = (near + far) * 0.5
        if (floor(x + wallX * f, z + wallZ * f, radius) > clearance) far = f
        else near = f
      }
      x += wallX * near
      z += wallZ * near
      p.climbing = true
      p.yaw = inward
      p.vy = (wasClimbing ? 11.5 : 9) * speed
      y = p.y + p.vy * dt
    }
  } else if (
    wasClimbing &&
    wantsClimb &&
    !p.wall &&
    floor(x + s * 0.38, z - c * 0.38, radius) >= p.y - 0.7
  ) {
    // Carry the last hand-over-hand step over the lip.
    p.vx = s * 9
    p.vz = -c * 9
    p.vy = 5
  } else if (p.wall && (travel || wasFlying) && !blocked) {
    // Cancel the tether and engine. A collision is a full stop, never
    // a mantle, even with forward and swing still held.
    p.rope = null
    p.gliding = false
    p.vx = p.vz = 0
    p.vy = min(0, p.vy)
    y = p.y + p.vy * dt
    p.castDelay = 0
  }
  if (x < bounds.left || x > bounds.right) {
    x = clamp(x, bounds.left, bounds.right)
    p.vx = 0
  }
  if (z < bounds.top || z > bounds.bottom) {
    z = clamp(z, bounds.top, bounds.bottom)
    p.vz = 0
  }
  // Give the player a short reaction window on a narrow roof. Walking
  // across it still works, and jumping, dashing or swinging exits instantly.
  if (
    p.footing &&
    !p.action &&
    !p.stun &&
    p.vy <= 0 &&
    !p.rope &&
    !p.gliding &&
    floor(x, z, supportRadius) < p.y - 0.3
  ) {
    x = p.x
    z = p.z
    p.vx = p.vz = 0
  }
  const ground = floor(x, z, supportRadius)
  if (y <= 0 && !ground && !land(x, z)) {
    if (y <= waterline) {
      p.swimming = true
      p.climbing = false
      p.rope = null
      p.vy = 0
      y = waterline
    }
  } else if (y <= ground) {
    if (p.vy < -3 && !p.stun && !p.action) {
      if (p.vy < -8 && ground > 0) p.footing = 0.34
      // Plant the feet on landing, especially when the stick is neutral.
      const brake = min(1, (side || gas ? 9 : 1.2) / max(1, hypot(p.vx, p.vz)))
      p.vx *= brake
      p.vz *= brake
    }
    p.rope = null
    p.ground = true
    p.vy = 0
    y = ground
  }
  if (!p.ground || p.action || p.stun) p.footing = 0
  if (!p.climbing && !p.action && !p.stun && hypot(p.vx, p.vz) > 0.65)
    p.yaw = atan2(p.vx, -p.vz)
  p.x = x
  p.y = y
  p.z = z
}
