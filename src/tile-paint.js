import { regionSize as D } from './tile-format.js'
function pathBounds(p) {
  const path = new Path2D()
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i],
      z = p[i + 1]
    path.lineTo(x, z)
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, z)
    b = Math.max(b, z)
  }
  path.closePath()
  return { path, l, t, r, b }
}
export let coastPaths
let lakePaths
export function initShore(outerShore, lakes) {
  coastPaths = outerShore.map(pathBounds)
  lakePaths = lakes.map(pathBounds)
}
function loops(c, p) {
  c.moveTo(p[0], p[1])
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1])
}
export function districtCanvas(tile, radar = false) {
  const canvas =
    typeof document === 'undefined'
      ? new OffscreenCanvas(1, 1)
      : document.createElement('canvas')
  canvas.width = canvas.height = D * (radar ? 1 : 2)
  const c = canvas.getContext('2d', { willReadFrequently: true })
  const scale = canvas.width / D
  c.scale(scale, scale)
  c.translate(-tile.x, -tile.z)
  const shape = new Path2D()
  for (const { path, l, t, r, b } of coastPaths) {
    if (r < tile.x || l > tile.x + D || t > tile.z + D || b < tile.z) continue
    shape.addPath(path)
  }
  c.fillStyle = radar ? '#99c2cf' : '#b0aca3'
  c.fillRect(tile.x, tile.z, D, D)
  c.fillStyle = radar ? '#329572' : '#63934d'
  c.beginPath()
  for (const p of tile.parks) {
    loops(c, p)
    c.closePath()
  }
  c.fill()
  const beds = new Map()
  for (const { p, w } of tile.roads) {
    const width = Math.round(w * 4) * 0.25
    let path = beds.get(width)
    if (!path) {
      path = new Path2D()
      beds.set(width, path)
    }
    loops(path, p)
  }
  c.lineJoin = 'round'
  c.lineCap = 'round'
  for (const [ink, dash] of radar
    ? [['#314365', 0]]
    : [
        ['#d1cfc6', 1.5],
        ['#4e575d', 0],
        ['#ebb957', -1],
      ]) {
    c.strokeStyle = ink
    if (dash < 0) c.setLineDash([2, 2.5])
    for (const [w, path] of beds) {
      if (dash < 0 && w < 3) continue
      c.lineWidth = dash < 0 ? 0.22 : w + dash
      c.stroke(path)
    }
  }
  c.setLineDash([])
  if (!radar) {
    c.fillStyle = '#142a423d'
    // Avoid one enormous self-intersecting shadow path. Small batches
    // prevent rasterization work growing quadratically with block density.
    let count = 0
    c.beginPath()
    for (const b of tile.buildings) {
      if (++count % 32 === 0) {
        c.fill()
        c.beginPath()
      }
      const p = b.p,
        dx = Math.min(b.h, 48) * 0.42,
        dz = Math.min(b.h, 48) * 0.27
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length
        if ((p[j] - p[i]) * dz - (p[j + 1] - p[i + 1]) * dx < 0) continue
        c.moveTo(p[i], p[i + 1])
        c.lineTo(p[j], p[j + 1])
        c.lineTo(p[j] + dx, p[j + 1] + dz)
        c.lineTo(p[i] + dx, p[i + 1] + dz)
        c.closePath()
      }
    }
    c.fill()
  } else {
    c.beginPath()
    c.fillStyle = '#7289a8'
    let count = 0
    for (const b of tile.buildings) {
      if (++count % 64 === 0) {
        c.fill()
        c.beginPath()
      }
      loops(c, b.p)
      c.closePath()
    }
    c.fill()
  }
  c.globalCompositeOperation = 'destination-in'
  c.fillStyle = '#fff'
  c.fill(shape)
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#163651'
  if (!radar) c.globalCompositeOperation = 'destination-out'
  for (const { path, l, t, r, b } of lakePaths) {
    if (r < tile.x || l > tile.x + D || t > tile.z + D || b < tile.z) continue
    c.fill(path)
  }
  return canvas
}
