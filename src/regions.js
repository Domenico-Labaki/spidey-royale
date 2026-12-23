// World units are shared with Manhattan. Each file covers a 512-unit square.
// Records use signed decimetres local to that square, allowing lossless integer
// coordinates even beyond the range of the short-form multiplayer packets.
import coast from './outer-coast.json' with { type: 'json' }
import names from './tile-index.json' with { type: 'json' }
import inland from './lakes.json' with { type: 'json' }
export const lakes = inland.map((row) => row.map((v) => v / 10))
export const regionSize = 512
export const outerShore = coast.map((p) => p.map((v) => v / 10))
export const regions = names.map((key) => {
  const [i, j] = key.split('_').map(Number)
  return { key, x: i * regionSize, z: j * regionSize }
})
export const nearby = (x, z, r) =>
  regions.filter(
    (a) =>
      a.x < x + r &&
      a.z < z + r &&
      a.x + regionSize > x - r &&
      a.z + regionSize > z - r,
  )
export const stops = [
  ['Uptown', -174, -1156],
  ['Midtown', -59.5, 133],
  ['Downtown', 80, 1164],
  ['The Battery', -12, 1293],
  ['Brooklyn', 601, 1267],
  ['Queens', 576, -186],
  ['The Bronx', 115, -1877],
  ['Staten Island', -245, 3069],
]
export const boroughLabels = [
  ['Manhattan', -110, -325],
  ['Brooklyn', 1750, 1804],
  ['Queens', 2976, -556],
  ['The Bronx', 562, -3192],
  ['Staten Island', -689, 5049],
]
export function readRegion(region, buffer) {
  const v = new Int16Array(buffer),
    buildings = [],
    roads = [],
    parks = []
  for (let i = 0; i < v.length;) {
    const kind = v[i++],
      length = v[i++] * 2
    if (length < 4 || i + length > v.length) throw Error('Incomplete map data')
    const p = new Float32Array(length)
    let l = Infinity,
      t = Infinity,
      r = -Infinity,
      b = -Infinity
    for (let j = 0; j < length; j += 2) {
      const x = (p[j] = region.x + v[i++] / 10),
        z = (p[j + 1] = region.z + v[i++] / 10)
      l = Math.min(l, x)
      t = Math.min(t, z)
      r = Math.max(r, x)
      b = Math.max(b, z)
    }
    if (kind > 0) {
      const x = (l + r) / 2,
        z = (t + b) / 2
      buildings.push({
        x,
        z,
        p,
        l,
        r,
        t,
        b,
        w: r - l,
        d: b - t,
        h: kind,
        style:
          (Math.abs(Math.round(x * 13 + z * 37)) + (kind > 18 ? 3 : 0)) % 6,
      })
    } else if (kind < 0) roads.push({ w: -kind / 10, p })
    else parks.push(p)
  }
  return { ...region, buildings, roads, parks }
}
