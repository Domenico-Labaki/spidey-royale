import names from './neighborhoods.json' with { type: 'json' }
import { outerShore, boroughLabels, lakes } from './regions.js'
import terrain from './terrain.json' with { type: 'json' }
export { lakes }
export function dice(seed) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const { districts, points, bridges } = terrain
// NYC statistical areas often join adjacent neighborhoods in one name.
// Keep the full area string so a long district can wrap beneath the radar.
const areas = names.map(([name, ...coords]) => {
  const p = coords.map((x) => x / 10)
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity
  for (let i = 0; i < p.length; i += 2) {
    l = Math.min(l, p[i])
    r = Math.max(r, p[i])
    t = Math.min(t, p[i + 1])
    b = Math.max(b, p[i + 1])
  }
  return { name, p, l, t, r, b }
})
function township(x, z) {
  const area = areas.find((a) => inside(a, x, z))
  if (area) return area.name
  return boroughLabels.reduce((a, d) =>
    Math.hypot(x - d[1], z - d[2]) < Math.hypot(x - a[1], z - a[2]) ? d : a,
  )[0]
}
export const district = (x, z) =>
  externalLand(x, z)
    ? township(x, z)
    : districts.reduce((a, d) =>
        Math.hypot(x - d[1], z - d[2]) < Math.hypot(x - a[1], z - a[2]) ? d : a,
      )[0]
export const blocks = [],
  shore = [terrain.shore, ...terrain.islands].map((row) =>
    row.map((v) => v / 10),
  )
export const battery = { x: -4, z: 1314, y: 0 },
  liberty = { x: -276, z: 1840, y: 0 },
  torch = { x: -269, y: 51, z: 1846 }
const bins = new Map(),
  hooks = new Map(),
  edges = new Map()
function polyContains(p, x, z) {
  let hit = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (
      p[i + 1] > z !== p[j + 1] > z &&
      x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]
    )
      hit = !hit
  return hit
}
function insert(map, key, o) {
  let arr = map.get(key)
  if (!arr) map.set(key, (arr = []))
  arr.push(o)
}
const otherEdges = new Map(),
  lakeEdges = new Map()
function traceCoast(polys, edges) {
  for (const p of polys) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const a = p[i + 1],
        b = p[j + 1]
      for (
        let v = Math.floor(Math.min(a, b));
        v <= Math.floor(Math.max(a, b));
        v++
      )
        insert(edges, v, [p[i], a, p[j], b])
    }
  }
}
traceCoast(lakes, lakeEdges)
traceCoast(shore, edges)
traceCoast(outerShore, otherEdges)
export function land(x, z) {
  return (
    (containsLand(edges, x, z) || externalLand(x, z)) &&
    !containsLand(lakeEdges, x, z)
  )
}
export function externalLand(x, z) {
  return containsLand(otherEdges, x, z)
}
function containsLand(edges, x, z) {
  let hit = false
  for (const [u, a, v, b] of edges.get(Math.floor(z)) || [])
    if (a > z !== b > z && x < ((v - u) * (z - a)) / (b - a) + u) hit = !hit
  return hit
}
function index(x, z, n = 12) {
  return Math.floor(x / n) + 1000 * Math.floor(z / n)
}
export function inside(b, x, z, m = 0) {
  if (!b || x < b.l - m || x > b.r + m || z < b.t - m || z > b.b + m)
    return false
  if (polyContains(b.p, x, z)) return true
  if (m > 0)
    return (
      polyContains(b.p, x + m, z) ||
      polyContains(b.p, x - m, z) ||
      polyContains(b.p, x, z + m) ||
      polyContains(b.p, x, z - m)
    )
  return false
}
export function lot(x, z, m = 0) {
  let best
  for (const b of bins.get(index(x, z)) || [])
    if ((!best || best.h < b.h) && inside(b, x, z, m)) best = b
  return best
}
export function floor(x, z, m = 0) {
  return lot(x, z, m)?.h || 0
}
// A streamed district is detached from the collision and grapple indexes on eviction.
// The permanent Manhattan array stays stable for deterministic spawn and activity seeds.
export function mountRegion(tile) {
  const roofs = new Map(),
    anchors = new Map()
  for (const o of tile.buildings) {
    for (
      let i = Math.floor((o.l - 1) / 12);
      i <= Math.floor((o.r + 1) / 12);
      i++
    )
      for (
        let j = Math.floor((o.t - 1) / 12);
        j <= Math.floor((o.b + 1) / 12);
        j++
      )
        insert(roofs, i + j * 1000, o)
    if (o.h >= 7) {
      for (let i = 0; i < o.p.length; i += Math.ceil(o.p.length / 8) * 2) {
        const a = { x: o.p[i], y: o.h + 0.5, z: o.p[i + 1] }
        insert(anchors, index(a.x, a.z, 48), a)
      }
    }
  }
  for (const [key, row] of roofs)
    bins.set(key, (bins.get(key) || []).concat(row))
  for (const [key, row] of anchors)
    hooks.set(key, (hooks.get(key) || []).concat(row))
  function detach(map, added) {
    for (const [key, row] of added) {
      const a = map.get(key)
      if (a.length === row.length) map.delete(key)
      else {
        const s = new Set(row)
        map.set(
          key,
          a.filter((v) => !s.has(v)),
        )
      }
    }
  }
  return () => {
    detach(bins, roofs)
    detach(hooks, anchors)
  }
}
function hook(a) {
  insert(hooks, index(a.x, a.z, 48), a)
}
const rand = dice(421)
function add(x, z, h, p) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (let i = 0; i < p.length; i += 2) {
    l = Math.min(l, p[i])
    r = Math.max(r, p[i])
    t = Math.min(t, p[i + 1])
    b = Math.max(b, p[i + 1])
  }
  const o = {
    x,
    z,
    h,
    w: r - l,
    d: b - t,
    l,
    r,
    t,
    b,
    p,
    style: Math.floor(rand() * 6),
  }
  blocks.push(o)
  for (let i = Math.floor((l - 1) / 12); i <= Math.floor((r + 1) / 12); i++)
    for (let j = Math.floor((t - 1) / 12); j <= Math.floor((b + 1) / 12); j++)
      insert(bins, i + j * 1000, o)
  if (h >= 15) {
    for (let i = 0; i < p.length; i += Math.ceil(p.length / 8) * 2)
      hook({ x: p[i], y: h + 0.5, z: p[i + 1] })
    if (h > 54) hook({ x, y: h + 9, z })
  }
  return o
}
for (const [x, z, h, ...p] of terrain.buildings)
  add(
    x / 10,
    z / 10,
    h,
    p.map((x) => x / 10),
  )
for (const [label, x, z] of points) {
  const nearby = blocks
    .filter((b) => Math.hypot(b.x - x, b.z - z) < 13)
    .sort((a, b) => b.h - a.h)
  if (nearby[0]) nearby[0].landmark = label
}
add(-264, 1846, 22, [-271, 1839, -257, 1839, -257, 1853, -271, 1853]).statue =
  true
add(
  torch.x,
  torch.z,
  49,
  [-271, 1844, -267, 1844, -267, 1848, -271, 1848],
).torch = true
hook(torch)
export const spawnLots = blocks.filter(
  (b) =>
    b.w > 8 && b.d > 8 && b.h < 100 && b.h >= 15 && floor(b.x, b.z) === b.h,
)
export const start = spawnLots
  .filter((b) => b.w > 11 && b.d > 10 && b.h > 43)
  .sort(
    (a, b) => Math.hypot(a.x + 50, a.z - 120) - Math.hypot(b.x + 50, b.z - 120),
  )[0]
export function clear(a, b, offset = 1.6) {
  const n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 1.7)
  for (let i = 1; i < n; i++) {
    const t = i / n
    if (
      floor(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) >
      a.y + offset + (b.y - a.y - offset) * t
    )
      return false
  }
  return true
}
export function chooseAnchor(p, yaw, steer = 0) {
  const falling = !p.ground && p.vy < -0.5
  const dx = Math.sin(yaw + steer * 0.35),
    dz = -Math.cos(yaw + steer * 0.35)
  let cost = 1e9,
    best = null
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      const list = hooks.get(index(p.x, p.z, 48) + i + j * 1000)
      if (!list) continue
      for (const a of list) {
        const x = a.x - p.x,
          z = a.z - p.z,
          h = a.y - p.y,
          f = x * dx + z * dz
        // Keep the forward cone as the first choice. During a dive a
        // visible side or overhead anchor is preferable to a missed catch.
        if (h < (falling ? 1.5 : 6) || f < (falling ? -18 : 4) || f > 95)
          continue
        const side = Math.abs(dx * z - dz * x)
        const score =
          side * 1.3 +
          Math.abs(f - 39) * 0.66 +
          Math.abs(h - 34) * 0.5 +
          (f < 4 || h < 6 ? 175 : 0)
        if (score < cost && Math.hypot(x, h, z) < 135 && clear(p, a)) {
          best = a
          cost = score
        }
      }
    }
  return best
}
export const bounds = { left: -2430, right: 5920, top: -4630, bottom: 7870 }
