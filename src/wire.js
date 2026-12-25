import { integrate } from './motion.js'
import { advanceCombat } from './combat.js'
import { buttons, moveByCode, routes } from './fighters.js'

// Protocol and move catalog change together. Browser and server share these
// codecs. Inputs are intent only, never a claimed position, hit or damage.
// Client prediction and the server must agree on brake timing and automatic roof catches.
export const protocol = 9
export const inputSize = 18
export const newer = (a, b) => a !== b && ((a - b) & 65535) < 32768
const angle = (v) => Math.atan2(Math.sin(v), Math.cos(v))
const scaled = (v, scale) => Math.round((v || 0) * scale)
const centiseconds = (n) => Math.min(255, Math.max(0, scaled(n, 100)))
// Preserve exact tick-aligned recovery windows. Decimal rounding of a two-tick
// lock to 0.07 seconds would block movement for three client steps.
const ticks = (n) => Math.min(255, Math.max(0, scaled(n, 30)))

export function controls({
  mask,
  tap,
  release,
  yaw,
  pitch,
  seq,
  cancel,
  tick,
  parent,
}) {
  const out = new DataView(new ArrayBuffer(inputSize))
  out.setUint16(0, seq, true)
  out.setUint16(2, mask, true)
  out.setUint16(4, tap, true)
  out.setUint16(6, release, true)
  out.setInt16(8, scaled(angle(yaw), 10000), true)
  out.setInt16(10, scaled(Math.max(-1.57, Math.min(1.57, pitch)), 10000), true)
  out.setUint16(12, tick, true)
  out.setUint16(14, parent, true)
  out.setUint8(
    16,
    (cancel ? 1 : 0) | (tick != null ? 2 : 0) | (parent != null ? 4 : 0),
  )
  out.setUint8(17, protocol)
  return new Uint8Array(out.buffer)
}

function viewOf(buf) {
  return ArrayBuffer.isView(buf)
    ? new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
    : new DataView(buf)
}

export function readControls(buf) {
  if (buf.byteLength !== inputSize) return null
  const data = viewOf(buf)
  const flags = data.getUint8(16)
  if (data.getUint8(17) !== protocol || flags > 7) return null
  const yaw = data.getInt16(8, true) / 10000
  const pitch = data.getInt16(10, true) / 10000
  if (Math.abs(yaw) > 3.1416 || Math.abs(pitch) > 1.57) return null
  const mask = data.getUint16(2, true)
  const tap = data.getUint16(4, true)
  const release = data.getUint16(6, true)
  if ((tap | mask | release) & 1024) return null
  if ((mask | release) & buttons.Brake) return null
  if (tap & buttons.Brake && !(tap & buttons.Space)) return null
  return {
    seq: data.getUint16(0, true),
    mask,
    tap,
    release,
    yaw,
    pitch,
    cancel: !!(flags & 1),
    tick: flags & 2 ? data.getUint16(12, true) : undefined,
    parent: flags & 4 ? data.getUint16(14, true) : undefined,
  }
}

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
      if (frame.cancel) frames.length = 0
      frames.push(frame)
      // Prefer a correction to re-simulating old inputs after a lost tab.
      if (frames.length > 22) frames.shift()
      return frame
    },
    reconcile(player, ack) {
      while (frames.length && !newer(frames[0].seq, ack)) frames.shift()
      if (!player.hp || player.onFerry) return
      // Continuous steering is sampled at 10 Hz. If the host has already
      // advanced two steps on the last mask, do not add these steps again.
      // Never discard a real edge without its explicit acknowledgement.
      while (
        frames.length &&
        ((frames[0].seq - ack) & 65535) <= player.heldTicks
      ) {
        const frame = frames[0]
        if (
          frame.cancel ||
          frame.tap ||
          frame.release ||
          frame.mask !== player.held
        )
          break
        frames.shift()
      }
      // Tick timers in the same order as prepare(). Hit resolution and
      // follow-up selection stay entirely on the host.
      for (const frame of frames) {
        advanceCombat(player)
        integrate(player, frame)
      }
    },
  }
}

const ground = 1,
  wall = 2,
  swimming = 4,
  climbing = 8,
  gliding = 16,
  diving = 32,
  wallRun = 64,
  braking = 128,
  rope = 256,
  gesture = 512,
  ledge = 1024,
  hit = 2048,
  cooldowns = 4096,
  bank = 8192,
  pair = 16384,
  attack = 32768
function flagsFor(p) {
  return (
    (p.ground ? ground : 0) |
    (p.wall ? wall : 0) |
    (p.swimming ? swimming : 0) |
    (p.climbing ? climbing : 0) |
    (p.gliding ? gliding : 0) |
    (p.diving ? diving : 0) |
    (p.wallRun ? wallRun : 0) |
    (p.braking ? braking : 0) |
    (p.rope ? rope : 0) |
    (p.travelTicks ||
    p.retractTicks ||
    p.zipTicks ||
    p.castQueued ||
    p.pending ||
    p.retract ||
    p.zipPending ||
    p.brace ||
    p.brakeTicks ||
    p.retractBrace ||
    p.bombTicks
      ? gesture
      : 0) |
    (p.ledge ? ledge : 0) |
    (p.hit ? hit : 0) |
    (p.bank ? bank : 0) |
    (p.grip >= 0 || p.grippedBy >= 0 ? pair : 0) |
    (p.action || p.combo || p.confirmed || p.pursuit ? attack : 0)
  )
}

const deadline = (time, tick) => Math.max(0, Math.min(255, (time || 0) - tick))
const dist2 = (p, q) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2

// Every packet is self-contained for the local actor. Remote actors can sleep
// until their next update. Reliable ordered WS delivery allows sparse updates.
export function encode(
  arena,
  id,
  last = new Map(),
  ack = 0,
  view = id,
  only = null,
  heldTicks = 0,
) {
  const v = new DataView(new ArrayBuffer(128 + 128 * arena.actors.length))
  let n = 0
  const byte = (x) => v.setUint8(n++, x)
  function word(x) {
    v.setUint16(n, x, true)
    n += 2
  }
  function float(x) {
    v.setFloat32(n, x, true)
    n += 4
  }
  function point(p, exact) {
    if (exact) {
      float(p.x)
      float(p.y)
      float(p.z)
    } else {
      word(scaled(p.x, 10))
      word(scaled(p.y, 10))
      word(scaled(p.z, 10))
    }
  }
  word(ack)
  v.setUint32(n, arena.tick, true)
  n += 4
  word(scaled(arena.ring.x, 10))
  word(scaled(arena.ring.z, 10))
  word(scaled(arena.ring.r, 10))
  const me = arena.actors[view],
    keyframe = arena.tick % 60 === 0 || arena.done
  for (const p of arena.actors) {
    const local = id === p.id
    if (!local && only && !only.has(p.id)) continue
    const prev = last.get(p.id)
    const info =
      (p.downBy >= 0 ? 128 | (p.downBy + 1) : p.owner + 1) |
      (p.flame ? 16 : 0) |
      (p.trip ? 32 : 0) |
      (p.hp % 1 ? 64 : 0)
    let flags = flagsFor(p)
    // Omit inactive local clocks, without depending on any previous packet.
    if (
      local &&
      (p.window ||
        p.cd ||
        p.lock ||
        p.inv ||
        p.stun ||
        p.counterUntil > arena.tick ||
        p.stunCap > arena.tick ||
        p.immuneUntil > arena.tick ||
        p.miss)
    )
      flags |= cooldowns
    const yaw = scaled(angle(p.yaw), 40)
    if (!local) {
      const range = dist2(p, me)
      // Never sleep an impact, change of allegiance, or elimination.
      if (
        prev &&
        !only &&
        !keyframe &&
        prev.hp === p.hp &&
        prev.info === info &&
        !(flags & pair || prev.flags & pair)
      ) {
        if (!p.hp && p.downBy < 0) continue
        // A 3-tick retraction fits exactly one regular snapshot. Keep all
        // visible travel transitions at full cadence, including the first
        // idle state after the gesture, even on a stationary character.
        // Match the 145-unit actor visibility limit in view.js. A client
        // that saw a cast should also see it end if the actor moves away.
        const visibleGesture =
          prev.flags & gesture || (range < 145 ** 2 && flags & gesture)
        const cadence = range > 120 ** 2 ? 15 : range > 48 ** 2 ? 6 : 1
        if (!visibleGesture && arena.tick % cadence !== 0) continue
        if (
          flags === prev.flags &&
          !(flags & (rope | attack | gesture | bank)) &&
          yaw === prev.yaw &&
          p.x === prev.x &&
          p.y === prev.y &&
          p.z === prev.z &&
          p.vx === prev.vx &&
          p.vy === prev.vy &&
          p.vz === prev.vz
        )
          continue
      }
      last.set(p.id, {
        flags,
        info,
        hp: p.hp,
        yaw,
        x: p.x,
        y: p.y,
        z: p.z,
        vx: p.vx,
        vy: p.vy,
        vz: p.vz,
      })
    }
    const exact = local || Math.abs(p.x) > 3050 || Math.abs(p.z) > 3050
    const moving = !!(local || p.vx || p.vy || p.vz)
    byte(p.id | (exact ? 128 : 0) | (moving ? 64 : 0) | (flags > 255 ? 32 : 0))
    byte(info)
    if (info & 64) float(p.hp)
    else byte(p.hp)
    if (flags > 255) word(flags)
    else byte(flags)
    point(p, exact)
    if (local) word(scaled(angle(p.yaw), 10000))
    else byte(yaw)
    if (moving) {
      if (local) {
        word(scaled(p.vx, 256))
        word(scaled(p.vy, 256))
        word(scaled(p.vz, 256))
      } else {
        for (const speed of [p.vx, p.vy, p.vz])
          byte(Math.max(-128, Math.min(127, scaled(speed, 2))))
      }
    }
    if (flags & rope) {
      point(p.rope, exact)
      if (local) float(p.rope.len)
      else word(scaled(p.rope.len, 128))
      word(Math.min(65535, scaled(p.rope.age, 30)))
    }
    if (flags & gesture) {
      // The old line may still be visible as a fresh target is selected.
      // Goblin uses the same clock with neither physical point present.
      word(
        (p.travelTicks || 0) |
          (p.retractTicks << 3) |
          (p.zipTicks << 5) |
          (p.castQueued ? 512 : 0) |
          (p.zipPending ? 1024 : 0) |
          (p.pending ? 2048 : 0) |
          (p.retract ? 4096 : 0) |
          (p.brace ? 8192 : 0) |
          (p.retractBrace ? 16384 : 0) |
          (p.brakeTicks ? 32768 : 0),
      )
      word(scaled(angle(p.travelYaw), 10000))
      if (p.pending) point(p.pending, exact)
      if (p.retract) {
        point(p.retract, exact)
        byte(scaled(p.retract.fraction, 100))
      }
      if (p.brace) point(p.brace, exact)
      if (p.retractBrace) point(p.retractBrace, exact)
      if (p.brakeTicks) byte(p.brakeTicks)
      if (p.k === 3) byte(p.bombTicks || 0)
    }
    if (flags & ledge) point(p.ledge, exact)
    if (flags & bank) byte(scaled(p.bank, 127))
    if (flags & pair) {
      byte(p.grip >= 0 ? p.grip + 1 : 0)
      byte(p.grippedBy >= 0 ? p.grippedBy + 1 : 0)
      byte(deadline(p.gripUntil, arena.tick))
    }
    if (flags & attack) {
      byte(p.action | (p.confirmed ? 16 : 0) | (p.pursuit ? 32 : 0))
      byte(moveByCode(p.k, p.combo)?.id || 0)
      byte(centiseconds(p.anim))
      byte((p.focus ?? -1) + 1)
    }
    if (local || flags & attack) word(p.serial)
    if (!local) continue
    word(p.held)
    const scored = p.kills || p.damage || p.place
    // Local prediction timers share two bytes. All durations are integer ticks.
    word(
      Math.min(22, heldTicks) |
        (p.jumpTicks << 5) |
        (p.zipCooldown << 9) |
        (p.preventGrab ? 16384 : 0) |
        (scored ? 32768 : 0),
    )
    if (scored) {
      byte(p.kills)
      word(p.damage)
      byte(p.place || 0)
    }
    if (flags & cooldowns) {
      byte(centiseconds(p.window))
      byte(ticks(p.cd))
      byte(ticks(p.lock))
      byte(ticks(p.inv))
      byte(ticks(p.stun))
      byte(deadline(p.counterUntil, arena.tick))
      byte(deadline(p.stunCap, arena.tick))
      byte(deadline(p.immuneUntil, arena.tick))
      byte(centiseconds(p.miss))
    }
    word(p.casts)
    if (p.k === 3) byte(p.lift)
  }
  return new Uint8Array(v.buffer, 0, n)
}

export function decode(buf, arena, id) {
  const v = viewOf(buf)
  let n = 0
  const byte = () => v.getUint8(n++),
    signed = () => v.getInt8(n++)
  function word() {
    n += 2
    return v.getUint16(n - 2, true)
  }
  function short() {
    n += 2
    return v.getInt16(n - 2, true)
  }
  function float() {
    n += 4
    return v.getFloat32(n - 4, true)
  }
  function point(exact, p = {}) {
    p.x = exact ? float() : short() / 10
    p.y = exact ? float() : short() / 10
    p.z = exact ? float() : short() / 10
    return p
  }
  function until() {
    const left = byte()
    return left ? arena.tick + left : 0
  }
  const ack = word()
  arena.tick = v.getUint32(n, true)
  n += 4
  arena.t = arena.tick / 30
  arena.ring = { x: short() / 10, z: short() / 10, r: word() / 10 }
  while (n < v.byteLength) {
    const tag = byte(),
      p = arena.actors[tag & 31],
      exact = !!(tag & 128)
    const local = p.id === id
    const info = byte()
    p.owner = info & 128 ? -1 : (info & 15) - 1
    p.downBy = info & 128 ? (info & 15) - 1 : -1
    p.flame = !!(info & 16)
    p.onFerry = !!(info & 32)
    p.hp = info & 64 ? float() : byte()
    const flags = tag & 32 ? word() : byte()
    p.climbing = !!(flags & climbing)
    p.swimming = !!(flags & swimming)
    p.ground = !!(flags & ground)
    p.wall = !!(flags & wall)
    p.wallRun = !!(flags & wallRun)
    p.diving = !!(flags & diving)
    p.gliding = !!(flags & gliding)
    p.braking = !!(flags & braking)
    p.hit = flags & hit ? 0.14 : 0
    point(exact, p)
    p.yaw = local ? short() / 10000 : signed() / 40
    if (tag & 64) {
      p.vx = local ? short() / 256 : signed() / 2
      p.vy = local ? short() / 256 : signed() / 2
      p.vz = local ? short() / 256 : signed() / 2
    } else p.vx = p.vy = p.vz = 0
    p.rope =
      flags & rope
        ? {
            ...point(exact),
            len: local ? float() : word() / 128,
            age: word() / 30,
          }
        : null
    const phase = flags & gesture ? word() : 0
    p.travelTicks = phase & 7
    p.retractTicks = (phase >> 3) & 3
    p.zipTicks = (phase >> 5) & 15
    p.castQueued = !!(phase & 512)
    p.zipPending = !!(phase & 1024)
    p.travelYaw = flags & gesture ? short() / 10000 : 0
    p.pending = phase & 2048 ? point(exact) : null
    p.retract =
      phase & 4096 ? { ...point(exact), fraction: byte() / 100 } : null
    p.brace = phase & 8192 ? point(exact) : null
    p.retractBrace = phase & 16384 ? point(exact) : null
    p.brakeTicks = phase & 32768 ? byte() : 0
    p.bombTicks = p.k === 3 && flags & gesture ? byte() : 0
    p.ledge = flags & ledge ? point(exact) : null
    p.bank = flags & bank ? signed() / 127 : 0
    p.grip = flags & pair ? byte() - 1 : -1
    p.grippedBy = flags & pair ? byte() - 1 : -1
    p.gripUntil = flags & pair ? until() : 0
    if (flags & attack) {
      const action = byte()
      p.action = action & 15
      p.confirmed = !!(action & 16)
      p.pursuit = !!(action & 32)
      p.combo = routes(p.k)[byte() - 1]?.code ?? ''
      p.anim = byte() / 100
      p.focus = byte() - 1
    } else {
      p.action = p.anim = 0
      p.confirmed = p.pursuit = false
      p.combo = ''
      p.focus = -1
    }
    if (local || flags & attack) p.serial = word()
    if (!local) continue
    p.held = word()
    const timers = word()
    p.heldTicks = timers & 31
    p.jumpTicks = (timers >> 5) & 15
    p.zipCooldown = (timers >> 9) & 31
    p.preventGrab = !!(timers & 16384)
    if (timers & 32768) {
      p.kills = byte()
      p.damage = word()
      p.place = byte()
    } else p.kills = p.damage = p.place = 0
    if (flags & cooldowns) {
      p.window = byte() / 100
      p.cd = byte() / 30
      p.lock = byte() / 30
      p.inv = byte() / 30
      p.stun = byte() / 30
      p.counterUntil = until()
      p.stunCap = until()
      p.immuneUntil = until()
      p.miss = byte() / 100
    } else {
      p.window = p.cd = p.lock = p.inv = p.stun = p.miss = 0
      p.counterUntil = p.stunCap = p.immuneUntil = 0
    }
    p.casts = word()
    if (p.k === 3) p.lift = byte()
  }
  return ack
}
