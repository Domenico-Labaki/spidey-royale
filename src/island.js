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
// Midpoint lookup for continuous character sweeps. Bins overlap by one metre
// so this covers the entire 1/30 s path plus the body's radius.
const empty = []
export const nearbyLots = (x, z) => bins.get(index(x, z)) || empty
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
    indexEdges(anchors, o)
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
// Store the ends of exposed façade segments at the actual roof elevation.
// Resolve visibility against the complete city when casting, so adjoining
// structures in an unloaded district cannot leave behind stale occlusion.
function indexEdges(map, o) {
  if (o.h < 4) return
  const points = o.p
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const x = points[i],
      z = points[i + 1]
    insert(map, index(x, z, 48), { x, z, y: o.h })
    if ((points[j] - x) ** 2 + (points[j + 1] - z) ** 2 > 144) {
      // Averaging two float32 vertices can add a bit that is lost on the
      // wire. Test the exact transmitted point against the neighbouring wall.
      const u = Math.fround((points[j] + x) / 2),
        v = Math.fround((points[j + 1] + z) / 2)
      insert(map, index(u, v, 48), { x: u, z: v, y: o.h })
    }
  }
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
  indexEdges(hooks, o)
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
export const spawnLots = blocks.filter(
  (b) =>
    b.w > 8 && b.d > 8 && b.h < 100 && b.h >= 15 && floor(b.x, b.z) === b.h,
)
export const start = spawnLots
  .filter((b) => b.w > 11 && b.d > 10 && b.h > 43)
  .sort(
    (a, b) => Math.hypot(a.x + 50, a.z - 120) - Math.hypot(b.x + 50, b.z - 120),
  )[0]
// Trace a finite 3D segment through extruded polygon footprints. Visit bins
// in traversal order. A sampled height at discrete intervals could let a
// line or projectile pass through a thin sign, corner or stepped parapet.
export function clear(a, b, offset = 1.0, hit = null) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    y = a.y + offset,
    dy = b.y - y
  if (!Number.isFinite(dx + dy + dz)) return false
  const low = Math.min(y, b.y) + 1e-5
  // Local predictors receive anchor coordinates as float32. Treat the
  // final millimetre as endpoint contact, even at distant map extents.
  const endpoint = 1 - 0.001 / Math.max(1, Math.abs(dx), Math.abs(dz))
  if (
    floor(a.x, a.z) > Math.max(0, y + 1e-5) ||
    (dy < 0 && floor(b.x, b.z) > Math.max(0, b.y + 1e-5))
  )
    return false
  let ix = Math.floor(a.x / 12),
    iz = Math.floor(a.z / 12)
  const sx = Math.sign(dx),
    sz = Math.sign(dz)
  const tx = dx ? Math.abs(12 / dx) : Infinity,
    tz = dz ? Math.abs(12 / dz) : Infinity
  let u = dx ? ((ix + (sx > 0)) * 12 - a.x) / dx : Infinity
  let v = dz ? ((iz + (sz > 0)) * 12 - a.z) / dz : Infinity
  const minx = Math.min(a.x, b.x),
    maxx = Math.max(a.x, b.x),
    minz = Math.min(a.z, b.z),
    maxz = Math.max(a.z, b.z)
  // Most callers can stop at the first blocked edge in a bin. A cable
  // guide or zip needs the nearest intersection on the segment instead.
  let nearest = Infinity
  for (;;) {
    const list = bins.get(ix + 1000 * iz)
    if (list)
      for (const o of list) {
        if (o.h <= low || o.r < minx || o.l > maxx || o.t > maxz || o.b < minz)
          continue
        const q = o.p
        for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
          const ex = q[i] - q[j],
            ez = q[i + 1] - q[j + 1],
            den = dx * ez - dz * ex
          if (Math.abs(den) < 1e-10) continue
          const ox = q[j] - a.x,
            oz = q[j + 1] - a.z,
            t = (ox * ez - oz * ex) / den
          if (t <= 0 || t >= endpoint || y + t * dy >= o.h - 1e-5) continue
          const f = (ox * dz - oz * dx) / den
          if (f < 0 || f > 1) continue
          if (!hit) return false
          if (t < nearest || (t === nearest && hit.h < o.h)) {
            nearest = t
            hit.x = a.x + dx * t
            hit.z = a.z + dz * t
            hit.y = y + t * dy
            hit.h = o.h
          }
        }
      }
    if (nearest <= Math.min(1, u, v)) return false
    if (Math.min(u, v) >= 1) return true
    if (u < v) {
      ix += sx
      u += tx
    } else {
      iz += sz
      v += tz
    }
  }
}

export const castReach = 168
// A zip aims low and ahead. Prefer the façade the rider actually faces,
// then an exposed corner nearby. Open air has no invented attachment.
export function zipAnchor(p, yaw) {
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw)
  const reach = castReach * 0.96
  const end = { x: p.x + reach * dx, y: p.y + 38, z: p.z + reach * dz }
  const hit = {}
  if (!clear(p, end, 1, hit) && hit.h && hit.y > p.y + 1.7)
    return { x: hit.x, y: hit.y, z: hit.z }
  const a = chooseAnchor(p, yaw, 0, 0.56)
  if (!a) return null
  const x = a.x - p.x,
    z = a.z - p.z
  return x * dx + z * dz > 0.54 * Math.hypot(x, z) ? a : null
}

// Pick opposite supports, with a bias toward open arms across the street.
// When there is a gap on one side, widen the search using the perpendicular
// axis. No pair can share a hook or pull from the same direction.
export function brakeAnchors(p, yaw) {
  const dx = Math.sin(yaw),
    dz = -Math.cos(yaw)
  const hooksNear = [null, null, null, null]
  const costs = [Infinity, Infinity, Infinity, Infinity]
  const center = index(p.x, p.z, 48)
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) {
      const row = hooks.get(center + i + 1000 * j)
      if (!row) continue
      for (const a of row) {
        const x = a.x - p.x,
          z = a.z - p.z
        const d2 = x * x + z * z
        const height = Math.min(28, a.y - p.y)
        if (
          height < 1.5 ||
          d2 < 25 ||
          d2 + height * height > castReach * castReach
        )
          continue
        const side = z * dx - x * dz,
          forward = x * dx + z * dz
        const axis = Math.abs(side) >= Math.abs(forward) ? 0 : 2
        const slot = axis + Number((axis ? forward : side) < 0)
        const score =
          Math.abs(axis ? side : forward) +
          0.6 * Math.abs(Math.sqrt(d2) - 27) +
          0.7 * Math.abs(height - 20)
        const old = hooksNear[slot]
        if (
          score > costs[slot] ||
          (score === costs[slot] &&
            (a.x > old.x || (a.x === old.x && a.z >= old.z)))
        )
          continue
        const target = { x: a.x, y: p.y + height, z: a.z }
        if (!clear(p, target)) continue
        hooksNear[slot] = target
        costs[slot] = score
      }
    }
  const [right, left, ahead, behind] = hooksNear
  if (right && left) return [right, left]
  if (ahead && behind) return [ahead, behind]
  return null
}
// Score the actual points that can be seen from the casting hand. Direction
// and useful height win over proximity. Ties use coordinates, so streaming
// order and movement speed cannot change the selected surface.
export function chooseAnchor(p, yaw, steer = 0, pitch = 0, arrival = null) {
  const aim = yaw + steer * 0.4,
    dx = Math.sin(aim),
    dz = -Math.cos(aim)
  const sight = clamp(0.55 - pitch * 0.54, 0.25, 1.25)
  const reach = p.k === 1 ? 30 : p.k === 2 ? 35 : 42
  const height = p.k === 1 ? 21 : p.k === 2 ? 28 : 33
  const center = index(p.x, p.z, 48)
  let best = null,
    cost = Infinity
  for (let band = 0; band <= 1; band++) {
    const span = band ? 4 : 2
    for (let i = -span; i <= span; i++)
      for (let j = -span; j <= span; j++) {
        if (band && Math.abs(i) <= 2 && Math.abs(j) <= 2) continue
        const row = hooks.get(center + i + 1000 * j)
        if (!row) continue
        for (const a of row) {
          const x = a.x - p.x,
            z = a.z - p.z,
            h = a.y - p.y
          if (h < 1.45) continue
          const f = x * dx + z * dz,
            side = Math.abs(x * dz - z * dx)
          if (f < (p.ground ? 1 : -0.43 * side)) continue
          const d2 = x * x + z * z
          if (d2 < 81 || d2 > castReach * castReach) continue
          const d = Math.sqrt(d2)
          // A tall tower may present a reachable façade even with the roof
          // beyond cast range. Pick a physical point on that vertical edge.
          const rise =
            h > height * 1.65
              ? Math.min(h, height + (sight - 0.4) * d * 0.6)
              : h
          if (d2 + rise * rise > castReach * castReach) continue
          const y = p.y + rise
          if (
            p.rope &&
            Math.abs(a.x - p.rope.x) < 0.2 &&
            Math.abs(a.z - p.rope.z) < 0.2
          )
            continue
          let score =
            side * 0.78 +
            Math.abs(d - reach) * 0.62 +
            Math.abs(rise - height) * 0.45 +
            Math.abs(rise - sight * d) * 0.23 +
            (f < 1 ? 42 : 0) +
            (rise < 5 ? 22 : 0)
          if (score > cost) continue
          const target = { x: a.x, y, z: a.z }
          if (!clear(p, target)) continue
          // A passing corner can hide a hook before the casting arm extends.
          // Favour points visible at both ends, but keep a fallback when
          // the rider could still steer clear. Never retarget after firing.
          if (arrival && (arrival.y + 0.1 >= y || !clear(arrival, target))) {
            score += 48
          }
          if (
            score > cost ||
            (score === cost &&
              best &&
              (a.x > best.x ||
                (a.x === best.x &&
                  (a.z > best.z || (a.z === best.z && y >= best.y)))))
          )
            continue
          best = target
          cost = score
        }
      }
    if (cost < 32) break
  }
  return best
}
export const bounds = { left: -2430, right: 5920, top: -4630, bottom: 7870 }
