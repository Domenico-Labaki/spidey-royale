import { blocks, bridges, shore, lakes } from './island.js'
import streets from './roads.json' with { type: 'json' }
export const { parks, roads } = streets
export const WIDTH = 1536,
  HEIGHT = 5120,
  OFFSET = 600
export function basemap(atlas = false) {
  const map = document.createElement('canvas')
  const resolution = atlas ? 1 : 1.5
  map.width = WIDTH * resolution
  map.height = HEIGHT * resolution
  const c = map.getContext('2d')
  c.scale(resolution, resolution)
  c.translate(WIDTH / 2, HEIGHT / 2 + OFFSET)
  function polygon(p, scale = 1) {
    c.beginPath()
    for (let i = 0; i < p.length; i += 2)
      c.lineTo(p[i] * scale, p[i + 1] * scale)
    c.closePath()
    c.fill()
  }
  if (atlas) {
    c.fillStyle = '#163651'
    c.fillRect(-768, -3160, 1536, 5120)
  }
  c.lineJoin = 'round'
  c.lineCap = 'round'
  for (const p of shore) {
    c.fillStyle = atlas ? '#99c2cf' : '#aaa9a5'
    polygon(p)
    c.lineWidth = 2
    c.strokeStyle = '#b4b7b6'
    c.stroke()
  }
  c.save()
  c.beginPath()
  for (const p of shore) {
    c.moveTo(p[0], p[1])
    for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1])
    c.closePath()
  }
  c.clip()
  for (const p of parks) {
    c.fillStyle = atlas ? '#329572' : '#609048'
    polygon(p, 0.1)
  }
  const lines = roads.map(([w, ...p]) => {
    const l = new Path2D()
    for (let i = 0; i < p.length; i += 2) l.lineTo(p[i] / 10, p[i + 1] / 10)
    return [w / 10, l]
  })
  for (const [col, d] of atlas
    ? [['#314365', 0]]
    : [
        ['#c0beb8', 1.0],
        ['#4e575d', 0],
      ]) {
    c.strokeStyle = col
    for (const [w, l] of lines) {
      c.lineWidth = w + d
      c.stroke(l)
    }
  }

  c.fillStyle = '#163651'
  if (!atlas) c.globalCompositeOperation = 'destination-out'
  for (const p of lakes) polygon(p)
  c.restore()
  if (atlas) {
    for (const [x, z, a, b] of bridges) {
      c.beginPath()
      c.moveTo(x, z)
      c.lineTo(a, b)
      c.strokeStyle = '#d3b790'
      c.lineWidth = 4
      c.stroke()
    }
    for (const b of blocks) {
      c.fillStyle = b.landmark ? '#ffca40' : b.h > 55 ? '#ecddce' : '#758eac'
      polygon(b.p)
    }
  }
  return map
}
