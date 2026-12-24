import { dist, integrate } from './sim.js'
import { chains } from './fighters.js'
const moveNumber = new Map(chains.map(([seq], i) => [seq, i + 1]))
// Version 4 acknowledges the last input consumed by a snapshot.
export const protocol = 4

export function movementHistory() {
  const frames = []
  let seq = 0
  return {
    reset() {
      frames.length = seq = 0
    },
    record(input) {
      seq = (seq + 1) & 65535
      const frame = { ...input, seq }
      frames.push(frame)
      // Bound replay work on a stalled connection.
      if (frames.length > 18) frames.shift()
      return frame
    },
    reconcile(player, ack) {
      while (frames.length && ((ack - frames[0].seq) & 65535) < 32768)
        frames.shift()
      if (player.hp && !player.onFerry)
        for (const frame of frames) integrate(player, frame)
    },
  }
}
const q = (n, a = 10) => Math.round(n * a)
export function encode(arena, id, last = new Map(), ack = 0) {
  const buf = new ArrayBuffer(1536),
    v = new DataView(buf)
  let n = 0
  const byte = (x) => v.setUint8(n++, x),
    short = (x) => {
      v.setInt16(n, x, true)
      n += 2
    },
    float = (x) => {
      v.setFloat32(n, x, true)
      n += 4
    }
  short(ack)
  short(arena.tick)
  short(q(arena.ring.x))
  short(q(arena.ring.z))
  short(q(arena.ring.r))
  const me = arena.actors[id],
    full = arena.tick % 60 === 0
  for (const a of arena.actors) {
    const prev = last.get(a.id)
    const info =
      (a.downBy >= 0 ? 128 | (a.downBy + 1) : a.owner + 1) |
      (a.gliding ? 16 : 0) |
      (a.flame ? 32 : 0) |
      (a.trip ? 64 : 0)
    // Actor indexes use five bits. The spare bits carry locomotion and
    // select float X/Z for distant districts outside the decimeter grid.
    // A rounded local coordinate can cross a wall and place prediction on the roof.
    const wide =
      a.id === id ||
      [a.x, a.z, a.rope?.x, a.rope?.z].some((x) => Math.abs(x) > 3200)
    const position = wide ? float : (x) => short(q(x))
    const tag =
      a.id | (a.climbing ? 32 : 0) | (a.swimming ? 64 : 0) | (wide ? 128 : 0)
    const flags =
      (a.ground ? 1 : 0) |
      (a.wall ? 2 : 0) |
      (a.rope ? 4 : 0) |
      (a.hit ? 8 : 0) |
      (a.action << 4)
    if (
      prev &&
      !full &&
      a.id !== id &&
      prev.hp === a.hp &&
      prev.tag === tag &&
      prev.info === info
    ) {
      const d = dist(a, me)
      if (
        (!a.hp && a.downBy < 0) ||
        arena.tick % (d > 120 ? 15 : d > 48 ? 6 : 3) !== 0
      )
        continue
      if (
        !a.action &&
        !a.rope &&
        flags === prev.flags &&
        q(a.x) === prev.x &&
        q(a.y) === prev.y &&
        q(a.z) === prev.z &&
        q(a.yaw, 20) === prev.yaw
      )
        continue
    }
    last.set(a.id, {
      flags,
      tag,
      info,
      x: q(a.x),
      y: q(a.y),
      z: q(a.z),
      yaw: q(a.yaw, 20),
      hp: a.hp,
    })
    byte(tag)
    byte(a.hp)
    byte(info)
    byte(flags)
    // Consecutive moves can have the same action but different poses.
    // Send the remaining time with the actual move, even on a repeat.
    if (a.action) byte(q(a.anim, 100))
    if (a.action || a.id === id) byte(moveNumber.get(a.combo) || 0)
    position(a.x)
    short(q(a.y))
    position(a.z)
    byte(q(a.yaw, 20))
    for (const k of ['vx', 'vy', 'vz'])
      byte(q(Math.min(63, Math.max(-63, a[k])), 2))
    if (a.rope) {
      position(a.rope.x)
      short(q(a.rope.y))
      position(a.rope.z)
      short(q(a.rope.len))
      byte(Math.min(255, q(a.rope.age, 30)))
    }
    if (a.id === id) {
      byte(a.energy)
      byte(a.kills)
      short(a.damage)
      byte(q(a.cd, 30))
      byte(q(a.lock, 30))
      byte(a.place || 0)
      byte(q(a.stun, 30))
      byte(a.air)
      byte(q(a.inv, 30))
      short(a.held)
      byte(q(a.castDelay, 100))
      byte(q(a.window, 100))
      byte(q(a.footing, 100))
    }
  }
  return new Uint8Array(buf, 0, n)
}
export function decode(buf, arena, id) {
  let n = 0
  const v = ArrayBuffer.isView(buf)
      ? new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
      : new DataView(buf),
    byte = () => v.getUint8(n++),
    signed = () => v.getInt8(n++),
    short = () => {
      n += 2
      return v.getInt16(n - 2, true)
    },
    float = () => {
      n += 4
      return v.getFloat32(n - 4, true)
    }
  const ack = short() & 65535
  arena.tick = short()
  arena.t = arena.tick / 30
  arena.ring = { x: short() / 10, z: short() / 10, r: short() / 10 }
  while (n < buf.byteLength) {
    const tag = byte(),
      a = arena.actors[tag & 31]
    a.climbing = !!(tag & 32)
    a.swimming = !!(tag & 64)
    const position = tag & 128 ? float : () => short() / 10
    a.hp = byte()
    const info = byte()
    a.owner = info & 128 ? -1 : (info & 15) - 1
    a.downBy = info & 128 ? (info & 15) - 1 : -1
    a.gliding = !!(info & 16)
    a.flame = !!(info & 32)
    a.onFerry = !!(info & 64)
    const f = byte()
    a.ground = !!(f & 1)
    a.wall = !!(f & 2)
    a.hit = f & 8 ? 0.14 : 0
    a.action = f >> 4
    a.anim = a.action ? byte() / 100 : 0
    a.combo = a.action || a.id === id ? (chains[byte() - 1]?.[0] ?? '') : ''
    a.x = position()
    a.y = short() / 10
    a.z = position()
    a.yaw = signed() / 20
    a.vx = signed() / 2
    a.vy = signed() / 2
    a.vz = signed() / 2
    a.rope =
      f & 4
        ? {
            x: position(),
            y: short() / 10,
            z: position(),
            len: short() / 10,
            age: byte() / 30,
          }
        : null
    if (a.id === id) {
      a.energy = byte()
      a.kills = byte()
      a.damage = short()
      a.cd = byte() / 30
      a.lock = byte() / 30
      a.place = byte()
      a.stun = byte() / 30
      a.air = byte()
      a.inv = byte() / 30
      a.held = short() & 65535
      a.castDelay = byte() / 100
      a.window = byte() / 100
      a.footing = byte() / 100
    }
  }
  return ack
}
export function controls({ mask, tap, yaw, seq = 0 }) {
  const out = new DataView(new ArrayBuffer(8))
  out.setUint16(6, seq, true)
  out.setUint16(0, mask, true)
  out.setUint16(2, tap || 0, true)
  out.setInt16(
    4,
    Math.round(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 1000),
    true,
  )
  return new Uint8Array(out.buffer)
}
