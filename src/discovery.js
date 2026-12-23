import { spawnLots, floor, clear, dice, start, clamp } from './island.js'

export const powers = [
  null,
  {
    name: 'Rush',
    color: '#4dffbf',
    seconds: 6,
    info: '15% more traversal speed',
  },
  { name: 'Guard', color: '#72cfff', seconds: 8, info: 'Absorb 18 damage' },
  {
    name: 'Echo',
    color: '#d4a0ff',
    seconds: 3,
    info: 'A decoy retraces your path',
  },
  {
    name: 'Rage',
    color: '#ff865f',
    seconds: 6,
    info: '+5 energy on three rival hits',
  },
]
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const near = (p, q, r) => gap(p, q) < r && clear(p, { ...q, y: q.y + 1 })
const inside = (g, q) =>
  g.mode === 'roam' || Math.hypot(g.ring.x - q.x, g.ring.z - q.z) < g.ring.r - 3
const roofLots = spawnLots.filter(
  (b) => b.h < 72 && floor(b.x, b.z, 0.55) === b.h,
)
export function createCityEvents(g, seed) {
  // Keep city generation independent of both the spawn and AI random streams.
  const roll = dice(seed ^ 0xd35a)
  const chosen = new Set([start])
  function roof(x, z, wide = false) {
    let best,
      score = Infinity
    for (const b of roofLots) {
      if (chosen.has(b) || (wide && (b.w < 13 || b.d < 12))) continue
      const d = (b.x - x) ** 2 + (b.z - z) ** 2
      if (d < score) {
        best = b
        score = d
      }
    }
    chosen.add(best)
    return { x: best.x, y: best.h, z: best.z }
  }
  const lanes = [],
    caches = [],
    guardIds = []
  const angle = (roll() - 0.5) * 2.15
  const endpoint = roof(Math.sin(angle) * 260, -210 - Math.cos(angle) * 177)
  for (const sign of [-1, 1]) {
    const nearStart = roof(start.x + sign * 48, start.z - 59)
    const midpoint = roof(endpoint.x * 0.46 + sign * 115, -98)
    lanes.push([
      { ...nearStart, y: nearStart.y + 6 },
      { ...midpoint, y: midpoint.y + 6 },
      { ...endpoint, y: endpoint.y + 5 },
    ])
  }
  const fort = roof(roll() > 0.5 ? 152 : -178, 50 + roll() * 147, true)
  if (g.mode !== 'roam') {
    for (const b of g.actors.slice(-3)) {
      if (!b.hench) continue
      const theta = (guardIds.length * Math.PI * 2) / 3
      for (let r = 3.5; r >= 0; r -= 0.5) {
        const x = fort.x + Math.sin(theta) * r,
          z = fort.z + Math.cos(theta) * r
        if (floor(x, z, 0.55) === fort.y) {
          Object.assign(b, { x, y: fort.y, z })
          break
        }
      }
      guardIds.push(b.id)
    }
  }
  let cycle = Math.trunc(roll() * 4)
  const add = (x, z) => caches.push({ ...roof(x, z), power: 1 + (cycle++ % 4) })
  for (const p of g.actors)
    if (!p.bot) add(p.x + (p.id % 2 ? 1 : -1) * 32, p.z - 27)
  // Wider exploration across the island, with a dense inner group as the ring closes.
  for (let i = 0; i < 33; i++)
    add(
      (roll() - 0.5) * 568,
      i < 13 ? roll() * 620 - 330 : 1300 - (i - 13) * 205,
    )
  const signal = roof(roll() * 240 - 120, roll() * 84 - 58)
  const origin = roof(roll() * 160 - 80, -69)
  // Precompute a closed, continuously sloped flight path above every roof on the loop.
  const points = Array.from({ length: 480 }, (_, i) => {
    const a = (i * Math.PI) / 240,
      x = origin.x + Math.sin(a) * 87,
      z = origin.z + Math.cos(a) * 132
    const y = Math.max(27, floor(x, z, 1.5) + 8)
    return { x, y, z }
  })
  for (let i = 0; i < 960; i++) {
    const j = i % 480,
      k = 479 - j
    points[j].y = Math.max(points[j].y, points[(j + 479) % 480].y - 1.5)
    points[k].y = Math.max(points[k].y, points[(k + 1) % 480].y - 1.5)
  }
  return {
    lanes,
    caches,
    fort,
    guardIds,
    points,
    signal,
    version: 0,
    lockers: [],
    race: 0,
    raid: 0,
    broadcast: 0,
    delivery: 0,
    drop: 0,
  }
}

export function courier(g) {
  const job = g.jobs,
    at = job.drop || g.tick,
    u = (at / 2) % 480,
    i = Math.floor(u)
  const a = job.points[i],
    b = job.points[(i + 1) % 480],
    f = u - i
  const x = a.x + f * (b.x - a.x),
    z = a.z + f * (b.z - a.z)
  let y = a.y + f * (b.y - a.y)
  if (job.drop) {
    const age = (g.tick - job.drop) / 30
    y = Math.max(floor(x, z, 0.55) + 1, y + 2 * age - 7 * age * age)
  }
  return { x, y, z, yaw: Math.atan2(b.x - a.x, b.z - a.z) }
}

export function marks(g, p, all = false) {
  const j = g.jobs,
    result = []
  const mark = (kind, label, point, color, extra = {}) => {
    if (inside(g, point))
      result.push({ ...point, kind, label, color, ...extra })
  }
  if (g.tick >= j.race && inside(g, j.lanes[0][2])) {
    for (const [i, lane] of j.lanes.entries()) {
      if (p.gate && p.lane !== i) continue
      mark(
        'race',
        p.gate === 2 ? 'Finish' : 'Gate ' + (p.gate + 1) + ' / 2',
        lane[p.gate],
        '#4cf7e4',
        { lane: i },
      )
    }
  }
  if (g.tick >= j.raid && j.guardIds.length) {
    const left = j.guardIds.filter(
      (i) => g.actors[i]?.hp && g.actors[i].owner < 0,
    ).length
    mark(
      'fort',
      left ? 'Stronghold · ' + left : 'Open locker',
      j.fort,
      '#ff9553',
      { left },
    )
  }
  if (g.tick >= j.delivery)
    mark('drone', j.drop ? 'Catch parcel' : 'Courier', courier(g), '#da98ff', {
      dropped: !!j.drop,
    })
  if (g.t >= 35 && g.tick >= j.broadcast)
    mark('signal', 'Signal cache', j.signal, '#faf198')
  for (const [i, c] of j.caches.entries()) {
    if (j.lockers[i] > g.tick) continue
    if ((all || gap(c, p) < 68) && inside(g, c))
      mark('cache', powers[c.power].name, c, powers[c.power].color, {
        index: i,
      })
  }
  return result
}
export const jobKinds = ['race', 'fort', 'drone', 'signal', 'cache']
export function tracked(g, p, items = marks(g, p)) {
  let list = items.filter((m) => m.kind === g.tracking)
  if (!list.length) list = items.filter((m) => m.kind !== 'cache')
  if (!list.length) list = items
  return list.reduce(
    (best, m) => (!best || gap(p, m) < gap(p, best) ? m : best),
    null,
  )
}

function claim(g, p, power, label) {
  p.item = power
  g.jobs.version++
  g.event('find', p, p, power, label)
}
export function trigger(g, p) {
  if (!p.item || p.boost || p.hench || !p.hp) return
  p.boost = p.item
  p.item = 0
  p.until = g.tick + powers[p.boost].seconds * 30
  p.uses = p.boost === 2 ? 18 : p.boost === 4 ? 3 : 0
  g.jobs.version++
  g.event('boost', p, p, p.boost, powers[p.boost].name)
}
export function absorb(g, p, q, amount) {
  if (p === q) return amount
  if (q.boost === 2) {
    const saved = Math.min(q.uses, amount)
    q.uses -= saved
    if (!q.uses) q.boost = 0
    g.jobs.version++
    amount -= saved
  }
  if (p.boost === 4 && !q.hench && amount > 0) {
    p.energy = Math.min(100, p.energy + 5)
    if (!--p.uses) p.boost = 0
    g.jobs.version++
  }
  return amount
}
export function intercept(g, p, reach) {
  const j = g.jobs
  if (p.hench || j.drop || j.delivery > g.tick || !g.tick) return
  const d = courier(g)
  if (!inside(g, d) || !near(p, d, reach)) return
  j.drop = g.tick
  j.version++
  g.event('parcel', p)
}
export function visit(g, p) {
  if (p.hench || p.trip || !p.hp) return
  const j = g.jobs
  const room = !p.item && !p.boost
  if (j.race <= g.tick && inside(g, j.lanes[0][2])) {
    for (const [i, lane] of j.lanes.entries()) {
      if (p.gate && p.lane !== i) continue
      const target = lane[p.gate]
      if (!inside(g, target) || !near(p, target, 12)) continue
      if (p.gate < 2) {
        p.lane = i
        p.gate++
        j.version++
        g.event('gate', p, p, p.gate)
      } else if (room) {
        claim(g, p, 1, 'Race won')
        j.race = g.tick + 30 * 38
        for (const a of g.actors) a.gate = 0
      }
      break
    }
  }
  if (p.item || p.boost) return
  if (j.drop && near(p, courier(g), 6) && inside(g, courier(g))) {
    claim(g, p, 3, 'Delivery')
    j.drop = 0
    j.delivery = g.tick + 30 * 22
  } else if (
    j.guardIds.length &&
    j.raid <= g.tick &&
    near(p, j.fort, 5) &&
    inside(g, j.fort) &&
    j.guardIds.every((i) => !g.actors[i]?.hp || g.actors[i].owner >= 0)
  ) {
    claim(g, p, 4, 'Stronghold')
    j.raid = Infinity
    g.event('flare', p)
  } else if (
    g.t >= 35 &&
    g.tick >= j.broadcast &&
    near(p, j.signal, 5) &&
    inside(g, j.signal)
  ) {
    claim(g, p, 2, 'Signal cache')
    j.broadcast = g.tick + 30 * 43
  } else {
    for (const [i, c] of j.caches.entries()) {
      if (
        j.lockers[i] > g.tick ||
        Math.abs(p.x - c.x) > 5 ||
        !near(p, c, 4.6) ||
        !inside(g, c)
      )
        continue
      claim(g, p, c.power, 'Cache')
      j.lockers[i] = g.tick + 30 * 50
      break
    }
  }
}

// Only send changes. The seed and server clock reproduce the rest on each client.
export function jobState(g) {
  const j = g.jobs
  return {
    type: 'jobs',
    data: [
      j.race,
      j.raid === Infinity ? -1 : j.raid,
      j.broadcast,
      j.delivery,
      j.drop,
      j.lockers,
      g.actors
        .filter((p) => !p.hench)
        .map((p) => [p.gate, p.lane, p.item, p.boost, p.until, p.uses]),
    ],
  }
}
export function syncJobs(g, data) {
  const j = g.jobs
  let roster
  ;[j.race, j.raid, j.broadcast, j.delivery, j.drop, j.lockers, roster] = data
  if (j.raid < 0) j.raid = Infinity
  roster.forEach((row, i) => {
    const p = g.actors[i]
    ;[p.gate, p.lane, p.item, p.boost, p.until, p.uses] = row
  })
}
