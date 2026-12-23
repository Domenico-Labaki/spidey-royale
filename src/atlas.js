import { districts } from './island.js'
import { marks, tracked } from './discovery.js'
import { friendly } from './sim.js'
import { basemap, WIDTH, HEIGHT, OFFSET } from './cartography.js'
import { drawDistricts } from './boroughs.js'
import { boroughLabels } from './regions.js'
let map
export function atlas(canvas, game, me, yaw, large) {
  map ??= basemap(true)
  const c = canvas.getContext('2d'),
    w = canvas.width,
    r = game.ring,
    full = large && canvas.city && !canvas.detail,
    close = !large || canvas.detail,
    cx = close ? me.x : full ? 1600 : 0,
    cz = close ? me.z : full ? 1550 : -OFFSET,
    span = large ? (canvas.detail ? 920 : full ? 12800 : 5240) : 180,
    s = w / span
  c.save()
  c.clearRect(0, 0, w, w)
  c.translate(w / 2, w / 2)
  c.scale(s, s)
  if (!large) c.rotate(-yaw)
  c.translate(-cx, -cz)
  c.fillStyle = '#163651'
  c.fillRect(-12000, -12000, 24000, 24000)
  c.drawImage(map, -WIDTH / 2, -HEIGHT / 2 - OFFSET, WIDTH, HEIGHT)
  drawDistricts(c, cx, cz, span / 2)
  if (game.mode !== 'roam') {
    c.fillStyle = '#d733614c'
    c.strokeStyle = '#ff7792'
    c.lineWidth = 3 / s
    c.beginPath()
    c.rect(-12000, -12000, 24000, 24000)
    c.arc(r.x, r.z, r.r, 0, Math.PI * 2, true)
    c.fill('evenodd')
    c.beginPath()
    c.arc(r.x, r.z, r.r, 0, Math.PI * 2)
    c.stroke()
  }
  if (full) {
    c.textAlign = 'center'
    c.lineJoin = 'round'
    c.fillStyle = '#fff'
    c.strokeStyle = '#172338'
    c.lineWidth = 6 / s
    c.font = '800 ' + 32 / s + 'px "Barlow Condensed"'
    for (const [name, x, z] of boroughLabels) {
      const xx = name === 'Manhattan' ? -850 : x
      c.strokeText(name.toUpperCase(), xx, z)
      c.fillText(name.toUpperCase(), xx, z)
    }
    c.fillStyle = '#9cd6f9'
    c.fillText('↖ N', 5120, -3120)
  } else if (large && !canvas.detail) {
    c.font = '800 111px "Barlow Condensed"'
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.strokeStyle = '#171931'
    c.lineWidth = 23
    c.lineJoin = 'round'
    let last = -4000
    for (const [name, x, z] of [...districts].sort((a, b) => a[2] - b[2])) {
      const dx = x > 20 ? 1070 : -1070,
        y = Math.max(last + 143, z)
      last = y
      c.strokeStyle = '#dbe8ea'
      c.lineWidth = 5
      c.beginPath()
      c.moveTo(x, z)
      c.lineTo(dx, y)
      c.stroke()
      c.strokeStyle = '#171931'
      c.lineWidth = 22
      c.textAlign = dx > 0 ? 'left' : 'right'
      c.fillStyle = '#ffffff'
      c.strokeText(name.toUpperCase(), dx, y + 24)
      c.fillText(name.toUpperCase(), dx, y + 24)
    }
    c.fillStyle = '#a9d8fb'
    c.font = '800 66px "Barlow Condensed"'
    c.fillText('H U D S O N', -1550, -2230)
    c.fillText('E A S T   R I V E R', 1620, -2070)
    c.fillText('↖ N', 1900, -2740)
  }
  c.lineWidth = 2 / s
  c.strokeStyle = '#13152b'
  for (const a of game.actors) {
    if (a === me || (!a.hp && a.downBy !== me.id)) continue
    c.fillStyle = friendly(me, a)
      ? '#26ffbd'
      : a.hench && a.owner < 0
        ? '#ffcc53'
        : '#ff424b'
    c.beginPath()
    c.arc(a.x, a.z, (a.hench ? 5 : 8) / s, 0, Math.PI * 2)
    c.fill()
    c.stroke()
  }
  const items = marks(game, me),
    goal = tracked(game, me, items)
  if (goal) {
    c.save()
    c.setLineDash([4 / s, 5 / s])
    c.strokeStyle = goal.color
    c.lineWidth = 2 / s
    c.beginPath()
    c.moveTo(me.x, me.z)
    c.lineTo(goal.x, goal.z)
    c.stroke()
    if (goal.kind === 'race') {
      const lane = game.jobs.lanes[goal.lane]
      c.globalAlpha = 0.55
      c.beginPath()
      for (const m of lane.slice(me.gate)) c.lineTo(m.x, m.z)
      c.stroke()
    }
    c.restore()
  }
  for (const m of [
    ...items.filter((m) => m !== goal),
    ...(goal ? [goal] : []),
  ]) {
    if (full && m !== goal) continue
    const size = (m === goal ? 13 : m.kind === 'cache' ? 6 : 9) / s
    c.save()
    c.translate(m.x, m.z)
    c.rotate(Math.PI / 4)
    c.strokeStyle = '#100a24'
    c.lineWidth = 3 / s
    c.fillStyle = m.color
    c.beginPath()
    if (m.kind === 'race') c.arc(0, 0, size, 0, Math.PI * 2)
    else c.rect(-size * 0.7, -size * 0.7, size * 1.4, size * 1.4)
    c.stroke()
    c.fill()
    if (m === goal) {
      c.lineWidth = 2.5 / s
      c.strokeStyle = '#fff'
      c.beginPath()
      c.arc(0, 0, size + 4 / s, 0, Math.PI * 2)
      c.stroke()
    }
    c.restore()
    if (large && canvas.detail && m.kind !== 'cache') {
      c.save()
      c.font = '800 26px "Barlow Condensed"'
      c.textAlign = 'center'
      c.strokeStyle = '#19132c'
      c.lineWidth = 6
      c.lineJoin = 'round'
      c.fillStyle = m.color
      c.strokeText(m.label.toUpperCase(), m.x, m.z - 22)
      c.fillText(m.label.toUpperCase(), m.x, m.z - 22)
      c.restore()
    }
  }
  c.translate(me.x, me.z)
  c.rotate(yaw)
  c.fillStyle = '#a9ffff'
  c.strokeStyle = '#122239'
  c.lineWidth = 3 / s
  c.beginPath()
  c.moveTo(0, -17 / s)
  c.lineTo(12 / s, 13 / s)
  c.lineTo(0, 8 / s)
  c.lineTo(-12 / s, 13 / s)
  c.closePath()
  c.fill()
  c.stroke()
  c.restore()
}
