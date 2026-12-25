import {
  spawnLots as blocks,
  start,
  battery,
  liberty,
  torch,
  dice,
  floor,
  clear,
  clamp,
} from './island.js'
import { createCityEvents, visit, trigger, absorb, marks } from './discovery.js'
import { banditHealth, heroes, buttons as key } from './fighters.js'
import { integrate, initialMotion, detach, resumeTravel } from './motion.js'
import {
  combatState,
  prepare,
  resolveContacts,
  releaseGrip,
  dist,
  angle,
  friendly,
  approach,
} from './combat.js'
export { dist, angle, friendly }
export { integrate, waterline } from './motion.js'
const { sin, cos, hypot, max, min } = Math
export const dt = 1 / 30
// The ring is a pressure mechanic. There is no ranking by score or timeout.
export const DURATION = 270
const radius = 0.22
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
// when interacting. Powers have a separate activation button.
export function interaction(p, actors) {
  if (dist(p, battery) < 12) return 'outbound'
  if (dist(p, liberty) < 12 || dist(p, torch) < 8) return 'return'
  if (actors.some((q) => canRecruit(p, q))) return 'recruit'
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
    hp: hench ? banditHealth : heroes[k].hp,
    ...initialMotion(),
    ...combatState(),
    ground: true,
    held: 0,
    brain: 0,
    target: -1,
    damage: 0,
    kills: 0,
    trip: 0,
    ferry: 0,
    flame: false,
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
  hurt(p, q, damage, checked = false) {
    if (!q.hp || (!checked && p !== q && q.inv > 0)) return 0
    const amount = min(q.hp, checked ? damage : absorb(this, p, q, damage))
    if (!amount) return 0
    q.hp -= amount
    q.hit = 0.16
    const credit = p.owner >= 0 ? this.actors[p.owner] : p
    if (p !== q) {
      credit.damage += amount
      this.event('hit', p, q, amount)
    }
    if (!q.hp) {
      releaseGrip(this, q)
      detach(q)
      q.outAt = this.tick
      q.place = this.actors.filter((a) => a.hp && !a.hench).length + 1
      if (p !== q && !q.hench) credit.kills++
      if (q.hench) {
        q.downBy = p !== q && !p.bot && !p.hench && p.hp ? p.id : -1
        q.owner = -1
      }
      Object.assign(q, combatState(), { vx: 0, vy: 0, vz: 0, held: 0, trip: 0 })
      releaseCrew(this.actors, q.id)
      this.event('ko', credit, q)
    }
    return amount
  }
  use(p) {
    if (p.hench || p.grip >= 0) return
    const action = interaction(p, this.actors)
    if (action === 'recruit') {
      const q = this.actors
        .filter((a) => canRecruit(p, a))
        .sort((a, b) => dist(p, a) - dist(p, b))[0]
      Object.assign(q, combatState(), {
        hp: banditHealth,
        downBy: -1,
        owner: p.id,
        brain: 0,
        target: -1,
        inv: 0.5,
      })
      this.event('join', p, q)
    } else if (action) {
      detach(p)
      Object.assign(p, combatState(), {
        trip: action === 'outbound' ? 1 : -1,
        ferry: 0,
      })
      this.event('ferry', p, p, p.trip)
    }
  }
  ai(p) {
    const owner = this.actors[p.owner],
      ring = this.ring
    // Give players a clean first cast at spawn. Attacking wakes a neutral
    // bandit immediately. Other fighters can still interrupt from tick one.
    if (p.hench && !owner && this.tick <= 90 && p.hp === banditHealth)
      return { mask: 0, yaw: p.yaw }
    const phase = this.tick + 13 * p.id
    if (p.item && !p.stun && !p.trip) trigger(this, p)
    if (--p.brain <= 0 || (!this.actors[p.target]?.hp && p.target >= 0)) {
      p.brain = 8 + (p.id % 6)
      p.target = -1
      let least = p.hench ? (owner ? 24 : 9) : Infinity
      for (const q of this.actors) {
        if (
          !q.hp ||
          friendly(p, q) ||
          q.trip ||
          (p.hench && q.hench && !owner && q.owner < 0)
        )
          continue
        const d = dist(p, q) + (q.hench && !p.hench ? 9 : 0)
        if (d < least) {
          p.target = q.id
          least = d
        }
      }
      p.goal = null
      if (!p.hench && least > 35 && !p.item && !p.boost) {
        const jobs = marks(this, p).filter((a) => a.kind !== 'fort' || !a.left)
        for (const spot of jobs)
          if (dist(p, spot) < min(least, 65)) {
            least = dist(p, spot)
            p.goal = spot
          }
      }
    }
    const rival = this.actors[p.target]
    let aim = p.goal || rival || owner
    if (owner && dist(p, owner) > 18) aim = owner
    const outside =
      hypot(p.x - ring.x, p.z - ring.z) >
      ring.r - max(2, min(12, ring.r * 0.07))
    if (!p.hench && (outside || !aim)) aim = { ...ring, y: 0 }
    if (!aim) return { mask: 0, yaw: p.yaw }
    const d = dist(p, aim),
      yaw = angle(p, aim)
    const fighting = aim === rival
    let mask = 0,
      tap = 0
    if (d > (aim === owner ? 4 : 1.25)) mask |= key.W
    if (d > 14) mask |= key.Sprint
    if (p.wall || p.climbing) mask |= key.Climb | key.W
    if (p.ledge || (p.ground && aim.y - p.y > 3 && phase % 36 === 0))
      mask |= key.Shift
    if (!p.hench || owner) {
      // AI uses the same held input and wind-up as a player. Keep the
      // original line until the approach, then coast before the next cast.
      const traveling = p.rope || p.gliding || p.travelTicks || p.castQueued
      if (traveling && !p.zipPending && d >= 10 && phase % 67 <= 55)
        mask |= key.Space
      else if (
        !traveling &&
        !p.wall &&
        !p.ledge &&
        !p.zipTicks &&
        !p.retractTicks &&
        d > 19 &&
        phase % 23 === 0
      ) {
        mask |= key.Space
        if (!p.zipCooldown && d < 42 && Math.abs(aim.y - p.y) < 4)
          mask |= key.Shift
      }
      if (p.y - aim.y > 10 && d < 19) mask |= key.Ctrl
    }
    if (fighting) {
      if (p.grip >= 0) tap |= phase % 2 ? key.M : key.N
      else if (p.combo === 'MN' && p.confirmed && !p.pursuit) tap |= key.Shift
      else if (
        !p.cd &&
        rival.attack?.target === p.id &&
        rival.attack.when - this.tick === 2 &&
        this.random() < (p.hench ? 0.06 : 0.23)
      )
        tap |= key.B
      else if (
        d < 3 ||
        (!p.hench && d < [14, 5, 10, 20][p.k] && phase % 12 === 0)
      ) {
        if (
          !p.lock &&
          !p.stun &&
          (p.hench ? phase % 22 === 0 : phase % 4 === 0)
        ) {
          if (d < 1.8 && phase % 9 === 0 && !p.hench) {
            mask = key.S
            tap |= key.N
          } else tap |= d > 3 || this.random() < 0.3 ? key.N : key.M
        }
      }
    }
    if (aim.kind === 'drone' && d < 5 && phase % 12 === 0) tap |= key.N
    return {
      mask,
      tap: tap | (mask & ~p.held),
      release: (p.held & ~mask) | (tap & key.Shift),
      yaw,
    }
  }
  step(inputs = []) {
    if (this.done) return
    this.tick++
    this.t = this.tick * dt
    this.events.length = 0
    if (this.mode !== 'roam') {
      const u = clamp((this.t - 30) / (DURATION - 30), 0, 1)
      this.ring = {
        x: this.finish.x * u,
        z: -575 * (1 - u) ** 3 + this.finish.z * u,
        r: 2574 * (1 - u) ** 2.1,
      }
    }
    for (const p of this.actors) {
      if (p.boost && (!p.hp || p.until <= this.tick)) {
        p.boost = p.uses = 0
        this.jobs.version++
      }
    }
    const orders = this.actors.map((p) =>
      !p.hp ? null : p.bot ? this.ai(p) : inputs[p.id],
    )
    for (const p of this.actors) {
      if (!p.hp) {
        if (p.downBy >= 0) {
          const y = floor(p.x, p.z, 0.18)
          p.vy -= 42 * dt
          p.y = max(y, p.y + p.vy * dt)
          if (p.y === y) {
            p.ground = true
            p.vy = 0
          }
        }
        continue
      }
      const i = prepare(this, p, orders[p.id])
      if (!p.trip && !p.stun) {
        if (i.tap & key.Use) this.use(p)
        if (i.tap & key.R && !p.trip) trigger(this, p)
      }
      integrate(p, i)
    }
    for (const p of this.actors) if (p.hp && p.attack) approach(this, p)
    resolveContacts(this)
    for (const p of this.actors) {
      if (p.recast) {
        if (p.hp && !p.stun && p.grippedBy < 0 && !p.trip)
          resumeTravel(p, p.recast)
        p.recast = null
      }
      if (!p.hp) continue
      visit(this, p)
      if (!p.flame && dist(p, torch) < 5 && !p.hench) {
        p.flame = true
        p.hp = heroes[p.k].hp
        this.event('flame', p)
      }
      if (
        this.mode !== 'roam' &&
        this.tick % 15 === 0 &&
        (!this.ring.r ||
          hypot(p.x - this.ring.x, p.z - this.ring.z) > this.ring.r)
      )
        this.hurt(p, p, this.ring.r ? 5 : 20)
    }
    if (this.mode !== 'roam') {
      const survivors = this.actors.filter((a) => !a.hench && a.hp)
      // A simultaneous elimination is a tie even when actor IDs differ.
      for (const p of this.actors)
        if (!p.hench && p.outAt === this.tick) {
          p.place = survivors.length ? survivors.length + 1 : 0
        }
      if (survivors.length < 2) {
        this.done = true
        this.winner = survivors[0]?.id ?? -1
        this.draw = !survivors.length
      }
    }
  }
}
