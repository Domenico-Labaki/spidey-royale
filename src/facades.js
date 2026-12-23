// Use each footprint's actual winding to keep the texture readable from
// outside. NYC's original polygons and the merged lots can run either way.
export function wallWinding(p) {
  let sum = 0
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length
    sum += p[i] * p[j + 1] - p[j] * p[i + 1]
  }
  return Math.sign(sum)
}
// A facade tile spans eight windows. Interpolate a separate whole number
// of stores per elevation, leaving very narrow walls free of partial signs.
export function shopSpan(u) {
  return u === 0 ? 0 : u < 0.375 ? -1 : Math.min(127, Math.round(u * 2))
}
