import { canRecruit, dist, friendly } from './sim.js'
import { banditHealth, heroes } from './fighters.js'

const player = { color: '#ff3552', tag: 'PLAYER' }
const bot = { color: '#ff827d', tag: 'BOT' }
const neutral = { color: '#ffcf4e', tag: 'BANDIT' }
const own = { color: '#32f4ca', tag: 'CREW' }
const hired = { color: '#ff9051', tag: 'GUARD' }
function identity(me, a) {
  if (!a.hench) return a.bot ? bot : player
  if (a.owner < 0) return neutral
  return friendly(me, a) ? own : hired
}
const dark = '#0b1326'

// Fighters get a nameplate and a chevron. Keep the smaller crew markers
// legible without surrounding the player with a wall of names.
export function nameplate(ctx, project, a, me, m, targeted, w, h, plates) {
  const offset = a.swimming ? 0.45 : m.root.scale.x * (a.k === 2 ? 2.55 : 2.36)
  const pos = project(m.p.x, m.p.y + offset, m.p.z)
  if (!pos) return
  const x = Math.round(pos[0]),
    y = Math.round(pos[1])
  if (x < 10 || x > w - 10 || y < 14 || y > h) return
  const r = dist(a, me)
  const role = identity(me, a)
  const human = role === player
  const color = role.color
  ctx.save()
  ctx.translate(x, y)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = dark
  ctx.lineWidth = 2
  ctx.fillStyle = color
  ctx.beginPath()
  if (a.hench) ctx.arc(0, -4, 4, 0, 2 * Math.PI)
  else {
    const size = human ? 10 : 7
    ctx.moveTo(-size, -size)
    ctx.lineTo(0, -size * 0.68)
    ctx.lineTo(size, -size)
    ctx.lineTo(0, 0)
    ctx.closePath()
  }
  if (
    !plates.some(
      (b) =>
        x >= b.x - 5 && x <= b.right + 5 && y >= b.y - 5 && y <= b.bottom + 12,
    )
  ) {
    ctx.fill()
    ctx.stroke()
  }
  if (y > 42 && (targeted || r < (human ? 120 : a.hench ? 27 : 48))) {
    const recruit = !a.hp && canRecruit(me, a)
    const tag = recruit ? 'RECRUIT' : !a.hp ? 'DOWN' : role.tag
    const badge = a.hench ? 0 : human ? 48 : 30
    const text = a.hench ? tag : a.name
    ctx.font = human
      ? '800 16px "Barlow Condensed",sans-serif'
      : '800 14px "Barlow Condensed",sans-serif'
    const width =
      badge + Math.min(130, Math.ceil(ctx.measureText(text).width)) + 16
    const left = Math.round(
      Math.max(6 - x, Math.min(w - x - width - 6, -width / 2)),
    )
    let top = human ? -39 : a.hench ? -28 : -35
    const height = human ? 21 : a.hench ? 16 : 19
    const bounds = {
      x: x + left,
      right: x + left + width,
      y: y + top,
      bottom: y + top + height + 4,
    }
    for (let step = 0; step <= 3; step++) {
      const conflict = plates.some(
        (b) =>
          bounds.x < b.right + 4 &&
          bounds.right > b.x - 4 &&
          bounds.y < b.bottom + 3 &&
          bounds.bottom > b.y - 3,
      )
      if (!conflict) break
      if (step === 3 || bounds.y < 36) {
        ctx.restore()
        return
      }
      bounds.y -= 28
      bounds.bottom -= 28
      top -= 28
    }
    plates.push(bounds)
    ctx.fillStyle = '#091123ed'
    ctx.fillRect(left, top, width, height + 4)
    ctx.fillStyle = a.hench ? color : '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, left + (width + badge) / 2, top + height / 2 + 1, 130)
    ctx.fillStyle = color
    if (badge) {
      ctx.fillRect(left, top, badge, height)
      ctx.fillStyle = human ? '#fff' : dark
      ctx.font = '800 13px "Barlow Condensed",sans-serif'
      ctx.fillText(tag, left + badge / 2, top + height / 2 + 1)
    }
    ctx.fillStyle = color
    ctx.fillRect(
      left,
      top + height + 1,
      width * (a.hp / (a.hench ? banditHealth : heroes[a.k].hp)),
      3,
    )
    if (targeted && a.hp) {
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 2
      ctx.strokeRect(left - 2, top - 2, width + 4, height + 8)
    }
  }
  ctx.restore()
}

// A player has a white ring and solid centre. Bots are hollow, while bandits
// and recruited guards always have small dots, regardless of allegiance.
export function mapMarker(c, me, a, s, radar) {
  const role = identity(me, a)
  const size = (a.hench ? 4 : role === player ? 11 : 8) / s
  let { x, z } = a
  // Spread close-range blips to the rim of the local arrow at the same
  // bearing. The full map always shows their true position.
  if (radar) {
    const delta = Math.hypot(x - me.x, z - me.z)
    const minRadius = 14 / s + size
    if (delta > 0 && delta < minRadius) {
      x = me.x + ((x - me.x) * minRadius) / delta
      z = me.z + ((z - me.z) * minRadius) / delta
    }
  }
  c.fillStyle = role.color
  c.strokeStyle = dark
  c.lineWidth = 2.5 / s
  c.beginPath()
  c.arc(x, z, size, 0, 2 * Math.PI)
  c.fill()
  c.stroke()
  if (a.hench) return
  c.beginPath()
  c.arc(x, z, size * 0.63, 0, 2 * Math.PI)
  c.lineWidth = 2.6 / s
  if (role === player) {
    c.strokeStyle = '#fff'
    c.stroke()
  } else {
    c.fillStyle = dark
    c.fill()
  }
}
