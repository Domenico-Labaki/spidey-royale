export const regionSize = 512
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
