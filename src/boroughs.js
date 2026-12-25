import * as T from 'three'
import { shopSpan, wallWinding } from './facades.js'
import { mountRegion, inside } from './island.js'
import { regionSize, nearby, readRegion, outerShore, lakes } from './regions.js'

import { districtCanvas, coastPaths, initShore } from './tile-paint.js'
initShore(outerShore, lakes)

const tiles = new Map(),
  pending = new Map(),
  retry = new Map()
const D = regionSize

let painter = null,
  painting = null
const queued = []
function paintNext() {
  if (painting || !queued.length) return
  const tile = queued.shift()
  if (tiles.get(tile.key) !== tile) {
    tile.resolve()
    paintNext()
    return
  }
  painting = tile
  const finish = (base, radar) => {
    if (tiles.get(tile.key) === tile) {
      tile.base = base
      tile.radar = radar
    } else {
      base.close?.()
      radar.close?.()
    }
    tile.resolve()
    painting = null
    paintNext()
  }
  const fallback = () => {
    // false means an earlier tile already disabled worker rendering.
    if (painter) painter.terminate()
    painter = false
    tile.bytes = null
    setTimeout(
      () => finish(districtCanvas(tile), districtCanvas(tile, true)),
      0,
    )
  }
  if (
    painter === false ||
    typeof OffscreenCanvas === 'undefined' ||
    !OffscreenCanvas.prototype.transferToImageBitmap
  ) {
    fallback()
    return
  }
  try {
    if (!painter) {
      painter = new Worker(new URL('./tile-worker.js', import.meta.url), {
        type: 'module',
      })
      // Reuse downloaded coast data instead of bundling a second copy.
      painter.postMessage({ outerShore, lakes })
    }
    painter.onerror = fallback
    painter.onmessage = ({ data }) => finish(data.ground, data.radar)
    const { x, z, key, bytes } = tile
    painter.postMessage({ region: { x, z, key }, bytes }, [bytes])
    tile.bytes = null
  } catch {
    fallback()
  }
}

function paint(tile, urgent = false) {
  if (!tile.painted) {
    tile.painted = new Promise((resolve) => {
      tile.resolve = resolve
    })
    queued.push(tile)
  }
  if (urgent && queued.includes(tile)) {
    queued.splice(queued.indexOf(tile), 1)
    queued.unshift(tile)
  }
  paintNext()
  return tile.painted
}
function load(a, urgent = false) {
  if (tiles.has(a.key)) return Promise.resolve(tiles.get(a.key))
  if (pending.has(a.key)) return pending.get(a.key)
  const work = fetch(import.meta.env.BASE_URL + 'nyc/' + a.key + '.bin?map=8', {
    priority: urgent ? 'high' : 'low',
    signal: AbortSignal.timeout(90000),
  })
    .then((res) => {
      if (!res.ok) throw Error('Map tile unavailable')
      return res.arrayBuffer()
    })
    .then((bytes) => {
      const tile = readRegion(a, bytes)
      tile.unmount = mountRegion(tile)
      tile.bytes = bytes
      tiles.set(tile.key, tile)
      retry.delete(a.key)
      return tile
    })
    .catch((e) => {
      retry.set(a.key, performance.now() + 12000)
      throw e
    })
    .finally(() => pending.delete(a.key))
  pending.set(a.key, work)
  return work
}

// A camera still pointing at the previous neighborhood can evict a new
// destination while its textures are being painted. Reserve each requested
// tile until every concurrent destination using it has finished loading.
const reservations = new Map()
export async function readyDistrict(x, z) {
  const near = nearby(x, z, 52)
  for (const { key } of near)
    reservations.set(key, (reservations.get(key) || 0) + 1)
  try {
    return await prepareDistrict(x, z, near)
  } finally {
    for (const { key } of near) {
      const count = reservations.get(key) - 1
      if (count) reservations.set(key, count)
      else reservations.delete(key)
    }
  }
}
async function prepareDistrict(x, z, near) {
  const landed = await Promise.all(near.map((a) => load(a, true)))
  await Promise.all(landed.map((tile) => paint(tile, true)))
  const buildings = landed.flatMap((tile) => tile.buildings)
  let best = null,
    cost = 1e9
  for (const b of buildings) {
    if (b.w < 4 || b.d < 4 || !inside(b, b.x, b.z)) continue
    const score = Math.hypot(x - b.x, z - b.z) - Math.min(60, b.h) * 0.67
    if (score < cost) {
      cost = score
      best = b
    }
  }
  return best
}

const outline = new Image()
outline.fetchPriority = 'low'
outline.src = import.meta.env.BASE_URL + 'nyc/boroughs.webp'
export function drawDistricts(c, x, z, r) {
  if (outline.complete && outline.naturalWidth)
    c.drawImage(outline, -2500, -4600, 8400, 12400)
  else {
    c.fillStyle = '#98bbc4'
    for (const item of coastPaths) c.fill(item.path)
  }
  if (r > 3100) return
  for (const tile of tiles.values()) {
    if (
      tile.x > x + r ||
      tile.z > z + r ||
      tile.x + D < x - r ||
      tile.z + D < z - r
    )
      continue
    if (!tile.radar) continue
    c.drawImage(tile.radar, tile.x, tile.z, D, D)
  }
}

function makeSector(group, material) {
  const xyz = [],
    uv = [],
    tile = [],
    frontage = [],
    color = [],
    ix = []
  function pt(x, y, z, u, v, k, tint) {
    xyz.push(x, y, z)
    uv.push(u, v)
    tile.push(k)
    frontage.push(shopSpan(u))
    color.push(tint, tint, tint * 0.98)
  }
  for (const { p, h, style, z } of group) {
    const n = p.length,
      reverse = wallWinding(p) > 0
    const off = (Math.abs(Math.ceil(z)) % 6) * 0.5
    const path = []
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n,
        ax = p[i],
        az = p[i + 1],
        bx = p[j],
        bz = p[j + 1],
        dx = bx - ax,
        dz = bz - az
      const len = Math.hypot(dx, dz)
      if (len < 0.03) continue
      const tint = 0.7 + 0.28 * Math.abs((0.76 * dx) / len - (0.65 * dz) / len)
      const u = Math.max(1, Math.round(len / 1.48)) / 8,
        base = tile.length
      for (const y of [0, h]) {
        const v = (y - 2.04) / 32 + off
        pt(ax, y, az, reverse ? u : 0, v, style, tint)
        pt(bx, y, bz, reverse ? 0 : u, v, style, tint)
      }
      ix.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
      path.push(new T.Vector2(ax, az))
    }
    const base = tile.length
    for (const v of path) pt(v.x, h, v.y, 0, 0, -1, 0.18 + 0.024 * style)
    for (const f of T.ShapeUtils.triangulateShape(path, []))
      ix.push(base + f[0], base + f[1], base + f[2])
  }
  const g = new T.BufferGeometry()
  for (const [name, a, n] of [
    ['position', xyz, 3],
    ['uv', uv, 2],
    ['tile', tile, 1],
    ['color', color, 3],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(a, n))
  g.setAttribute('frontage', new T.Int8BufferAttribute(frontage, 1))
  g.setIndex(ix)
  g.computeBoundingSphere()
  return new T.Mesh(g, material)
}

function ground(tile) {
  const map = new T.CanvasTexture(tile.base)
  // WebGL ignores unpackFlipY for transferred ImageBitmap objects.
  if (tile.base.close) {
    map.repeat.y = -1
    map.offset.y = 1
  }
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(
    new T.PlaneGeometry(D, D),
    new T.MeshBasicMaterial({ map, alphaTest: 0.45 }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(tile.x + D / 2, -0.025, tile.z + D / 2)
  tile.sections = new Map()
  for (const b of tile.buildings) {
    const i = Math.floor(b.x / 128),
      j = Math.floor(b.z / 128),
      key = i + j * 256
    if (!tile.sections.has(key))
      tile.sections.set(key, {
        x: i * 128 + 64,
        z: j * 128 + 64,
        rows: [],
        height: 0,
      })
    const s = tile.sections.get(key)
    s.rows.push(b)
    s.height = Math.max(s.height, b.h)
  }
  return mesh
}

function evict(tile, scene) {
  if (tile.ground) {
    tile.unloadStreet?.()
    scene.remove(tile.ground)
    tile.ground.material.map.dispose()
    tile.ground.material.dispose()
    tile.ground.geometry.dispose()
    for (const s of tile.sections.values())
      if (s.mesh) {
        scene.remove(s.mesh)
        s.mesh.geometry.dispose()
      }
  }
  tile.base?.close?.()
  tile.radar?.close?.()
  tile.unmount()
  tiles.delete(tile.key)
}

// Only build detail within sight of the camera. The same polygons feed the radar,
// roof collisions and swing anchors. The time budget prevents a new borough from
// doing every triangulation and texture upload during a single animation frame.
export function outerCity(scene, material, streets) {
  let lastX = Infinity,
    lastZ = Infinity,
    nextCheck = 0
  return (cam, menu) => {
    const { x, z } = cam.position
    const now = performance.now()
    if (Math.abs(x - lastX) + Math.abs(z - lastZ) > 42 || now >= nextCheck) {
      lastX = x
      lastZ = z
      nextCheck = now + 1800
      // Reserve bandwidth for a selected destination. The fixed menu camera
      // looks down Manhattan and can reuse the two nearest waterfront tiles.
      const target = nearby(x, z, menu ? 305 : 660).sort(
        (a, b) =>
          Math.hypot(a.x + 256 - x, a.z + 256 - z) -
          Math.hypot(b.x + 256 - x, b.z + 256 - z),
      )
      for (const a of target) {
        if (
          tiles.has(a.key) ||
          pending.has(a.key) ||
          (retry.get(a.key) || 0) > now
        )
          continue
        if (pending.size >= 3) break
        load(a)
          .catch(() => {})
          .finally(() => {
            nextCheck = 0
          })
      }
      for (const t of tiles.values())
        if (
          !reservations.has(t.key) &&
          (Math.abs(x - t.x - 256) > 1130 || Math.abs(z - t.z - 256) > 1130)
        )
          evict(t, scene)
    }
    let nearest = Infinity,
      need = null
    for (const t of tiles.values()) {
      const r = Math.hypot(t.x + 256 - x, t.z + 256 - z)
      if (!t.base) {
        paint(t)
        continue
      }
      if (!t.ground) {
        if (r - 220 < nearest) {
          nearest = r - 220
          need = { t }
        }
        continue
      }
      t.ground.visible = r < 985
      for (const sector of t.sections.values()) {
        const range = Math.hypot(x - sector.x, z - sector.z)
        const show = range < (sector.height > 27 ? 651 : 402)
        if (sector.mesh) {
          sector.mesh.visible = show
          if (range > 850) {
            scene.remove(sector.mesh)
            sector.mesh.geometry.dispose()
            sector.mesh = null
          }
        } else if (show && range < nearest) {
          nearest = range
          need = { sector }
        }
      }
    }
    if (need?.t) {
      scene.add((need.t.ground = ground(need.t)))
      need.t.unloadStreet = streets?.extend?.(need.t)
    } else if (need?.sector)
      scene.add((need.sector.mesh = makeSector(need.sector.rows, material)))
  }
}
