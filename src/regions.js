// World units are shared with Manhattan. Each file covers a 512-unit square.
// Records use signed decimetres local to that square, allowing lossless integer
// coordinates even beyond the range of the short-form multiplayer packets.
import coast from './outer-coast.json' with { type: 'json' }
import names from './tile-index.json' with { type: 'json' }
import inland from './lakes.json' with { type: 'json' }
export const lakes = inland.map((row) => row.map((v) => v / 10))
import { regionSize } from './tile-format.js'
export { regionSize, readRegion } from './tile-format.js'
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
