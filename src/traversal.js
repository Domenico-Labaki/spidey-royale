import { Vector3 as V, Quaternion as Q, Euler } from 'three'
import { jointChain } from './anatomy.js'
import {
  bombDuration,
  castTicks,
  retractionTicks,
  zipDuration,
  lineGuide,
} from './motion.js'
import { sampleAttack, smooth, strikeTargets } from './choreography.js'

const { abs, max, min, hypot, sin, cos, PI, exp } = Math
const unit = (x) => min(1, max(0, x))
const normal = new V(),
  aim = new V(),
  poseEuler = new Euler(),
  sole = new Q()
const shoulder = new V(),
  shoulderQ = new Q(),
  hip = new V(),
  pole = new V()
const forearm = new V()
// Width of the support polygon, staggering, body compression, breastbone
// inclination, back-foot tuck, natural stride in bind-pose units.
const styles = [
  [0.28, 0.22, 0.146, 0.22, 0.41, 2.9],
  [0.19, 0.23, 0.092, 0.09, 0.58, 2.76],
  [0.36, 0.16, 0.182, 0.31, 0.31, 2.54],
  [0.24, 0.18, 0.108, 0.17, 0.35, 2.73],
  [0.23, 0.14, 0.079, 0.11, 0.38, 2.59],
]

// The pose and the line use one frame. A queued relaunch cannot expose
// its anchor until the old strand is all the way back at the wrist.
export function sampleCast(p, frame = {}, time = 0) {
  const pulling = p.retractTicks > 0
  const firing = !pulling && p.travelTicks > 0
  const zip = !pulling && !firing && p.zipTicks > 0
  const step = pulling
    ? -p.retractTicks
    : firing
      ? p.travelTicks
      : zip
        ? 10 + p.zipTicks
        : 0
  if (frame.step !== step || time < frame.since || time - frame.since > 0.15)
    frame.since = time
  // A folded glider has no world-space endpoint. Preserve the last
  // visible opening if the rider aborts a deployment before lock.
  if (pulling && !(frame.step < 0)) {
    frame.open = frame.draw || 1
    frame.zipReturn = !!frame.zip
  } else if (!pulling) frame.zipReturn = false
  frame.step = step
  // Interpolate within the current tick. Only the simulation can lock.
  const sub = min(0.95, max(0, (time - frame.since) * 30))
  frame.draw = firing ? unit((p.travelTicks + sub) / castTicks) : 0
  frame.reel = pulling ? unit((p.retractTicks - sub) / retractionTicks) : 0
  frame.zip = zip ? unit((p.zipTicks - sub) / zipDuration) : 0
  frame.zipPending = firing && p.zipPending
  frame.anchor = pulling ? p.retract : firing || zip ? p.pending : p.rope
  frame.brace = pulling ? p.retractBrace : p.brace
  if (Number.isFinite(p.x)) {
    if (frame.anchor) frame.anchor = lineGuide(p, frame.anchor)
    if (frame.brace) frame.brace = lineGuide(p, frame.brace)
  }
  // A brake loads after attachment. Keep its phase independent of
  // the remaining tap timer, which becomes zero on a sustained hold.
  if (p.braking && (p.rope || p.gliding)) {
    if (frame.bracedAt == null || time < frame.bracedAt)
      frame.bracedAt = time - (p.rope?.age || 0)
    frame.braceAge = Math.max(p.rope?.age || 0, time - frame.bracedAt)
  } else {
    frame.bracedAt = null
    frame.braceAge = 0
  }
  // In rig space +X is the fighter's left. The ordinary line is left
  // handed. A second shot uses the opposite socket for each side of the V.
  frame.side =
    frame.brace || zip || frame.zipPending || frame.zipReturn ? -1 : 1
  frame.fraction = pulling
    ? unit(p.retract?.fraction ?? frame.open) * frame.reel
    : firing
      ? frame.draw
      : zip || p.rope || p.gliding
        ? 1
        : 0
  return frame
}

// Find a point in the fighter's displayed coordinates. Aim, camera and
// authoritative combat never depend on rendered bones.
function localPoint(out, body, q) {
  const root = body.parent,
    origin = root.position
  const dx = q.x - origin.x,
    dz = q.z - origin.z
  const c = cos(root.rotation.y),
    s = sin(root.rotation.y)
  return out
    .set(c * dx - s * dz, q.y - origin.y, s * dx + c * dz)
    .divide(root.scale)
    .divide(body.scale)
    .applyQuaternion(sole.copy(body.quaternion).invert())
}

export function traversal(k, body, bones, sides, baseHeight) {
  const { pelvis, spine_01, spine_02, spine_03, neck_01, head } = bones
  const spine = [spine_01, spine_02, spine_03]
  const [width, stagger, sink, lean, tuck, stride] = styles[k]
  const limbs = sides.map(
    ({ s, leg, shin, foot, arm, fore, fist, fingers }) => ({
      s,
      leg,
      arm,
      foot,
      fist,
      fingers,
      reach: jointChain(arm, fore, fist),
      plant: jointChain(leg, shin, foot),
      hand: new V(),
      ankle: new V(),
      lastHand: new V(),
      lastAnkle: new V(),
    }),
  )
  let then = -Infinity,
    gait = 0,
    land = 0,
    grounded = false,
    wall = false,
    kickOff = 0
  let airborne = 0,
    pitch = 0,
    bend = 0,
    turn = 0,
    roll = 0,
    vertical = 0,
    offset = 0,
    fall = 0
  const last = new V(),
    opponent = new V()
  const localCast = {}
  return (p, time, target, vault, cast = sampleCast(p, localCast, time)) => {
    const elapsed = time - then,
      reset = elapsed > 0.16 || elapsed < 0
    const dt = reset ? 0 : elapsed
    then = time
    const { vx = 0, vy = 0, vz = 0 } = p
    const running = hypot(vx, vz)
    const climb = !!p.climbing,
      hang = !!p.ledge,
      swim = !!p.swimming
    const riding = k === 3 && p.gliding && !climb && !swim
    const swing = !!p.rope,
      dive = p.diving && !swing
    const air = !p.ground && !swim && !climb && !hang && !riding
    const heavy = k === 2,
      cat = k === 1
    // The free limbs trail on descent and tuck as the fighter rises.
    // A cast begins with a reach instead of snapping the torso into place.
    const swingLoad = swing ? smooth((p.rope.age ?? 0.24) / 0.23) : 0
    const pump = swing ? smooth((running - 4) / 13) * swingLoad : 0
    const age = p.rope?.age ?? 0
    const winch = swing && cat && !p.braking ? sin(PI * unit(age / 0.48)) : 0
    const heave = swing && heavy && !p.braking ? sin(PI * unit(age / 0.74)) : 0
    const down = p.hp === 0,
      grabbed = p.grippedBy >= 0,
      gripping = p.grip >= 0
    const hit = down || grabbed || p.stun > 0
    const attack = hit ? null : sampleAttack(p)
    const gesture = !hit && !gripping && !hang && !climb && !swim && !vault
    const castOut = gesture ? cast.draw : 0
    const reel = gesture ? cast.reel : 0
    const zip = gesture ? cast.zip : 0
    const prepare = castOut || reel
    const stretch = castOut ? smooth(castOut / 0.75) : smooth(reel)
    const arming = prepare ? sin(PI * prepare) : 0
    // Launch in three beats. Compression peaks at the end of the cast,
    // then the hand loads the line as the body accelerates past the wrist.
    // The last few ticks open the free arm into the release.
    const zipCast = cast.zipPending && castOut
    const zipReel = cast.zipReturn && reel
    const flight = zip ? 1 : zipReel ? smooth(reel) : 0
    const drive = flight ? smooth((1 - zip) / 0.43) : 0
    const open = flight ? smooth((0.52 - zip) / 0.52) : 0
    const strain = flight ? sin(PI * drive) : 0
    const brace = !!p.braking
    // Extend both arms, sit back under load, then draw the elbows in.
    // The small counter-rotation of the shoulders continues during a hold.
    const tension = cast.braceAge || 0
    const weight = brace ? smooth(tension / 0.21) : 0
    const pull = weight * (1 - smooth((tension - 0.28) / 0.43))
    const exertion = weight * sin(tension * 12) * (0.45 + 0.55 * pull)
    const spread = !!cast.brace
    const blast =
      gesture && k === 3 && p.bombTicks ? smooth(p.bombTicks / bombDuration) : 0
    const breath = sin(time * 2.68 + (p.id || 0) * 0.51)
    const root = body.parent
    const dist = reset ? 0 : last.distanceTo(root.position) / root.scale.x
    if (reset) {
      land = 0
      kickOff = 0
      airborne = 0
    }
    if (!reset && p.ground && !grounded) land = 0.2 * unit((-fall + 2) / 12)
    if (!reset && air && wall && !swing) kickOff = 0.22
    grounded = !!p.ground
    wall = climb || hang
    fall = vy
    airborne = air ? airborne + dt : 0
    const sprint = smooth(running / 7)
    const move = p.ground ? smooth(running / 1.28) : 0
    // Advance from distance traveled, with a cadence limit for very fast
    // movement and network corrections. Opposite hands and feet lead.
    const cycleLength = climb ? 2.02 : stride + 0.89 * sprint
    if (move || climb)
      gait = (gait + min(dist / cycleLength, dt * (climb ? 2.45 : 3.15))) % 1
    last.copy(root.position)
    const cycle = gait * 2 * PI,
      strideWave = sin(cycle)
    const along =
      (vx * sin(p.yaw || 0) - vz * cos(p.yaw || 0)) / max(0.1, running)
    const across =
      (-vx * cos(p.yaw || 0) - vz * sin(p.yaw || 0)) / max(0.1, running)
    const lift = unit(vy / 11),
      drop = unit(-vy / 18)
    const landing = land > 0 ? sin(PI * unit(land / 0.22)) : 0
    const launch = unit(1 - airborne / 0.23) * lift
    const bank = p.bank || 0
    let h = baseHeight - sink + 0.009 * breath
    let leanX = lean + 0.012 * breath,
      side = 0,
      twist = 0.19,
      hipTilt = 0
    let hipOffset = 0,
      hipForward = 0,
      hipRoll = 0,
      eyes = 0
    // Flight banks the entire support plane. The feet and deck share
    // this transform, even as the spine counters the turn.
    body.rotation.set(
      riding ? (brace ? -0.19 - 0.24 * pull : 0.11 * drop - 0.16 * lift) : 0,
      0,
      riding ? bank * 0.44 : 0,
      'ZXY',
    )
    if (down) {
      h = 0.48
      leanX = 0.67
      hipTilt = 0.36
      eyes = 0.29
      twist = -0.37
    } else if (grabbed) {
      h -= 0.1
      leanX = 0.27
      hipTilt = 0.17
      hipForward = 0.09
      eyes = 0.12
      side = -0.13
    } else if (swim) {
      const stroke = sin(time * 6.8)
      h = 0.12 + 0.046 * stroke
      hipTilt = 0.91
      leanX = 0.21
      side = 0.29 * stroke
      twist = 0.12 * stroke
      eyes = -0.7
    } else if (hang) {
      h = 1.041
      leanX = 0.14
      twist = 0
      eyes = -0.36
    } else if (climb) {
      h = 0.92 + 0.053 * abs(strideWave)
      hipTilt = 0.11
      leanX = 0.13
      twist = 0.19 * strideWave
      hipOffset = 0.051 * strideWave
      eyes = -0.31
    } else if (riding) {
      h = 0.819 - 0.061 * abs(bank) - 0.074 * weight - 0.09 * pull
      hipTilt = brace ? -0.08 - 0.15 * pull : 0.11
      leanX = brace ? 0.08 + 0.11 * pull + 0.03 * exertion : 0.22
      side = -bank * 0.32
      twist = -0.43
      hipForward = brace ? -0.1 : 0.02
    } else if (swing) {
      const slope = Math.atan2(vy, max(3, running))
      h = 1.04 - 0.065 * pump
      hipTilt = -0.16 - 0.16 * pump - slope * 0.47
      leanX = heavy ? 0.24 : cat ? 0.11 : 0.16
      eyes = -0.19
      twist = 0.13 + 0.17 * pump
      side = 0.12 + across * 0.17
      if (brace) {
        h = (p.ground ? 0.86 : 1.01) - 0.14 * pull + 0.023 * exertion
        hipForward = -0.055 - 0.11 * pull
        hipTilt = -0.29 - 0.34 * pull - 0.07 * pump
        leanX = 0.16 + 0.15 * weight - 0.09 * pull + 0.047 * exertion
        eyes = -0.075 + 0.19 * pull
        twist = 0.056 * exertion
        side = -0.041 * exertion
      } else if (cat) {
        hipTilt -= 0.43 * winch + 0.14 * lift
        twist -= 0.69 * winch + 0.31 * lift
        side -= 0.41 * winch
        leanX += 0.42 * winch
      } else if (heavy) {
        h -= 0.09 + 0.11 * heave
        hipTilt += 0.26 - 0.43 * heave
        twist += 0.39 * heave
        leanX += 0.27
        side += 0.21 * heave
      }
    } else if (air) {
      h = 1.013
      hipTilt = dive ? 2.24 : launch * 0.15 + drop * 0.48 - 0.16 * lift
      leanX = dive ? 0.41 : 0.19
      eyes = dive ? -0.55 : -0.12
      twist = dive ? 0.05 : 0.21 - lift * 0.42
      side = across * 0.21
      if (kickOff > 0) hipTilt -= 0.79 * unit(kickOff / 0.22)
    } else {
      h +=
        (sink - 0.087) * move + move * 0.046 * cos(cycle * 2) - 0.29 * landing
      hipOffset = 0.042 * strideWave * move
      hipRoll = 0.049 * strideWave * move
      hipTilt = along * 0.18 * move + 0.29 * landing
      twist = 0.19 * (1 - move) - strideWave * 0.29 * move
      leanX += move * (0.13 * sprint - 0.07) + 0.26 * landing
      eyes = -0.1 * move - 0.31 * landing
    }
    if (prepare && !zipReel) {
      // Brace at the hips, bring the casting shoulder through and open the
      // free hand to balance. A half-cancel leads straight back to guard.
      if (zipCast) {
        const load = smooth(castOut / 0.78)
        h += ((heavy ? 0.66 : 0.59) - h) * load
        twist += (0.39 - twist) * stretch
        side += (0.085 - side) * stretch
        hipTilt += (0.24 - hipTilt) * load
        leanX += (0.39 - leanX) * load
        hipForward -= 0.08 * load
        eyes -= 0.28 * load
      } else {
        h -= arming * (heavy ? 0.19 : 0.13)
        twist += spread
          ? -twist * stretch
          : (k === 3 ? -0.38 : -0.51) * stretch + 0.24 * arming
        side += spread ? -side * stretch : 0.12 * stretch
        hipTilt += spread ? -0.31 * stretch : arming * 0.12
        leanX -= 0.17 * stretch
        eyes -= 0.22 * stretch
      }
      if (reel) {
        hipTilt -= 0.13 * reel
        leanX += 0.19 * arming
      }
      if (air && dive && !zipCast) {
        hipTilt *= 1 - stretch * 0.96
        leanX *= 1 - stretch * 0.82
      }
    }
    if (flight) {
      const extension = drive * (1 - 0.43 * open)
      h += ((heavy ? 0.66 : 0.59) + 0.28 * drive + 0.09 * open - h) * flight
      hipTilt += (0.24 + 0.56 * extension - hipTilt) * flight
      leanX += (0.39 + 0.13 * strain - 0.18 * drive - leanX) * flight
      twist += (0.39 - 0.74 * extension - twist) * flight
      side += (0.085 - 0.19 * extension - side) * flight
      hipForward += (-0.08 + 0.24 * extension) * flight
      eyes += (-0.28 - 0.31 * extension - eyes) * flight
    }
    if (blast) {
      h += (0.66 - h) * blast
      hipTilt += (-0.34 - hipTilt) * blast
      leanX += (0.48 - leanX) * blast
      twist += (-0.61 - twist) * blast
      eyes -= 0.31 * blast
    }
    if (hit && !down && !grabbed) {
      const recoil = 0.4 + 0.6 * unit((p.stun || 0) * 6)
      leanX = -0.32 * recoil
      hipTilt = -0.21 * recoil
      twist = -0.38
      side = 0.18
      eyes = -0.15
      h -= 0.14
    }
    if (gripping) {
      h -= 0.074
      leanX = 0.28
      hipTilt = 0.11
      hipForward = 0.155
      twist = 0
    }
    if (vault) {
      const effort = sin(PI * vault.phase)
      h = 1.04 - 0.36 * effort
      hipTilt = effort * 0.36
      leanX = 0.15 + effort * 0.45
      twist = effort * 0.18
      eyes = -effort * 0.4
    }
    if (attack) {
      h -= attack.drop
      leanX += attack.lean
      twist = twist * (1 - attack.weight) + attack.yaw
      side += attack.roll
      hipOffset -= attack.roll * 0.19
      if (!riding) hipForward += attack.reach * (attack.kick ? 0.055 : 0.12)
      if (attack.a === 8) hipOffset -= attack.side * attack.drive * 0.19
    }
    const ease =
      reset ||
      vault ||
      attack ||
      hang ||
      riding ||
      gripping ||
      grabbed ||
      prepare ||
      flight
        ? 1
        : 1 - exp(-dt * 26)
    vertical += (h - vertical) * ease
    bend += (leanX - bend) * ease
    turn += (twist - turn) * ease
    pitch += (hipTilt - pitch) * ease
    roll += (side - roll) * ease
    offset += (hipOffset - offset) * ease
    pelvis.position.set(offset, vertical, hipForward)
    pelvis.rotation.set(pitch, turn * 0.36, hipRoll, 'YXZ')
    spine_01.rotation.set(bend * 0.42, turn * 0.22, roll * 0.42)
    spine_02.rotation.set(bend * 0.34, turn * 0.25, roll * 0.31)
    spine_03.rotation.set(bend * 0.24, turn * 0.17, roll * 0.27)
    neck_01.rotation.set(-bend * 0.25 + eyes * 0.58, -turn * 0.3, -roll * 0.24)
    head.rotation.set(
      -bend * 0.33 + eyes * 0.42,
      -turn * 0.49 + 0.04 * sin(time * 1.4),
      -roll * 0.39,
    )
    const enemy = target ? localPoint(opponent, body, target) : null
    if (enemy) enemy.y += 1.34
    for (const l of limbs) {
      const { s, leg, arm, hand, ankle, foot, fingers } = l
      shoulder.copy(pelvis.position)
      shoulderQ.copy(pelvis.quaternion)
      for (const joint of spine) {
        shoulder.add(normal.copy(joint.position).applyQuaternion(shoulderQ))
        shoulderQ.multiply(joint.quaternion)
      }
      const clavicle = arm.parent
      const primary = s === cast.side
      const end = primary ? cast.anchor : cast.brace
      const held = swing && end
      const casting = (primary || spread) && k !== 3 && (prepare || flight)
      const reachUp = hang || held || climb || casting
      clavicle.rotation.set(
        0,
        attack?.side === s ? -s * attack.drive * 0.21 : 0,
        reachUp ? s * 0.28 : 0,
      )
      shoulder.add(normal.copy(clavicle.position).applyQuaternion(shoulderQ))
      shoulderQ.multiply(clavicle.quaternion)
      shoulder.add(normal.copy(arm.position).applyQuaternion(shoulderQ))
      hip
        .copy(leg.position)
        .applyQuaternion(pelvis.quaternion)
        .add(pelvis.position)
      hand.set(
        s * (heavy ? 0.49 : 0.32),
        heavy ? 1.03 : 1.13,
        s > 0 ? 0.46 : 0.26,
      )
      ankle.set(s * width, 0.083, s * stagger)
      let toe = 0,
        turnout = s * 0.15,
        knee = s * 0.35,
        curl = heavy || cat ? 0.16 : 0.77
      if (down) {
        hand.set(s * 0.41, s > 0 ? 0.09 : 0.61, s > 0 ? 0.36 : 0.48)
        ankle.set(s * 0.36, 0.092, s > 0 ? 0.32 : -0.38)
        toe = s > 0 ? 0 : 0.74
      } else if (grabbed) {
        hand.set(0.19 * s, 1.18, 0.38)
        curl = 0.33
        ankle.set(s * 0.29, 0.083, s * 0.25)
      } else if (swim) {
        const phase = time * 6.8 + (s > 0 ? PI : 0)
        hand.set(
          s * (0.41 + 0.2 * abs(cos(phase))),
          0.37 + 0.45 * cos(phase),
          0.52 + 0.64 * sin(phase),
        )
        ankle.set(0.17 * s, -0.13 + s * 0.17 * sin(phase * 3), -0.75)
        toe = 1.01
        curl = 0.06
      } else if (hang) {
        localPoint(hand, body, p.ledge)
        hand.x += s * 0.25
        hand.y -= 0.04
        ankle.set(s * 0.29, s > 0 ? 0.52 : 0.22, 0.38)
        knee = s * 1.12
        toe = 0.82
        curl = 0.44
      } else if (climb) {
        const phase = cycle + (s > 0 ? PI : 0)
        const shift = cos(phase)
        const lift = max(0, sin(phase))
        const reach = p.wallRun ? 0.36 : 0.26
        hand.set(
          s * (0.32 + 0.09 * lift),
          1.52 + shift * reach,
          0.5 - lift * 0.21,
        )
        ankle.set(
          s * 0.33,
          0.4 - shift * 0.26,
          0.39 - max(0, -sin(phase)) * 0.19,
        )
        toe = 0.98
        knee = s * 1.54
        curl = 0.03
      } else if (riding) {
        ankle.set(s * 0.27, 0.108, s * 0.126 + 0.04)
        turnout = s * 0.34
        hand.set(
          s * (0.77 - 0.16 * abs(bank)),
          1.26 + bank * s * 0.15,
          (s > 0 ? 0.38 : -0.18) + (brace ? 0.32 : 0),
        )
        curl = s > 0 ? 0.75 : 0.2
      } else if (swing) {
        const lead = s === (cat ? -1 : 1)
        const folded = lead || brace
        hand.set(
          s * (cat ? 0.88 : 0.73),
          1.26 + 0.31 * lift - 0.24 * drop,
          -0.11 - 0.28 * pump - 0.17 * drop,
        )
        ankle.set(
          s * (heavy ? 0.42 : 0.34),
          folded ? 0.61 + 0.18 * pump : 0.23 + 0.17 * lift,
          folded ? 0.48 + 0.18 * lift : -0.31 - 0.28 * pump,
        )
        toe = folded ? 0.22 : 1.01
        if (cat && !lead && !brace) ankle.z = -0.64 - 0.18 * pump
        if (heavy && lead && !brace) ankle.y -= 0.29
        if (cat && !brace) {
          ankle.y += (lead ? 0.13 : 0.36) * winch
          ankle.z += (lead ? -0.34 : 0.21) * winch
          hand.set(
            -0.49 - 0.36 * pump,
            1.54 - 0.33 * winch,
            -0.43 - 0.31 * winch,
          )
          toe += 0.56 * winch
          knee = s * (lead ? 0.93 : 0.18)
        } else if (heavy && !brace) {
          ankle.x *= 1.16
          ankle.y += 0.16 * heave
          knee = s * 1.41
          hand.set(-0.54, 0.43 + 0.24 * heave, 0.16 - 0.69 * heave)
          curl = 0.33 + 0.45 * heave
        }
        if (brace) {
          const lead = s === (cat ? -1 : 1)
          if (p.ground) {
            ankle.set(s * (width + 0.11), 0.083, s * 0.23)
            toe = 0
          } else {
            ankle.set(
              s * (width + 0.12 + 0.07 * pull),
              (lead ? 0.4 : 0.26) + (lead ? 0.22 : 0.1) * pull,
              (lead ? 0.42 : 0.16) + 0.25 * pull + 0.09 * pump,
            )
            toe = 0.24 - 0.28 * pull
          }
          knee = s * (0.58 + 0.42 * weight)
        }
        curl = 0.14
      } else if (air) {
        if (dive) {
          hand.set(s * 0.33, 1.08, -0.63)
          ankle.set(s * 0.16, 1.76, -0.6)
          toe = 1.19
        } else {
          const lead = s > 0
          hand.set(
            s * (0.87 - 0.39 * lift),
            1.41 + lift * s * 0.53 + drop * 0.31,
            lead ? 0.25 : -0.19,
          )
          ankle.set(
            s * 0.31,
            lead ? 0.59 + 0.21 * launch : 0.29 + 0.14 * lift,
            lead ? 0.4 : -0.51,
          )
          toe = lead ? 0.31 : 0.85
          if (kickOff > 0 && lead) ankle.z += 0.29
        }
        curl = 0.12
      } else {
        // First half of the cycle is a planted pass, then a heel lift,
        // knee drive and toe placement. Contact stays on the ground.
        const phase = (gait + (s > 0 ? 0.5 : 0)) % 1
        const stance = 0.51 - 0.19 * sprint
        const flight = unit((phase - stance) / (1 - stance))
        const arc = sin(PI * flight)
        const step =
          phase < stance ? 0.5 - phase / stance : smooth(flight) - 0.5
        const travel = step * (1.04 + 0.19 * sprint) * move
        ankle.x = s * (width - 0.092 * move) + across * travel
        ankle.z = s * stagger * (1 - move) + along * travel
        ankle.y += move * arc * (0.28 + tuck * (1 - flight))
        toe = arc * move * (0.72 - 0.62 * flight)
        const pump = cos(phase * 2 * PI)
        hand.lerp(
          aim.set(
            s * (0.32 + 0.12 * abs(pump)),
            1.22 - pump * 0.29,
            0.13 - 0.51 * pump,
          ),
          move,
        )
        hand.y -= landing * 0.39
      }
      if (vault) {
        const f = vault.phase
        const load = sin(PI * f)
        localPoint(aim, body, vault.edge)
        aim.x += s * 0.25
        hand.lerp(aim, 1 - smooth((f - (s > 0 ? 0.52 : 0.38)) / 0.38))
        ankle.set(
          s * 0.34,
          0.083 + load * (s > 0 ? 0.69 : 0.48),
          s * 0.22 + load * (s > 0 ? 0.16 : -0.43),
        )
        toe = load * 0.68
        knee = s * 0.98
      }
      if (prepare || flight) {
        if (casting) {
          // Keep the wrist aimed at the captured point, even when the
          // player has already turned to look for their next landing.
          if (end) localPoint(aim, body, end).sub(shoulder).normalize()
          else {
            const delta = PI - (p.travelYaw ?? p.yaw ?? 0) - root.rotation.y
            aim
              .set(
                sin(delta),
                cast.zipPending || flight ? 0.06 : 0.48,
                cos(delta),
              )
              .normalize()
          }
          const extension = flight
            ? 0.59 - 0.16 * strain - 0.12 * open
            : 0.24 + 0.36 * stretch
          aim.multiplyScalar(extension).add(shoulder)
          if (flight) {
            aim.x += s * 0.12 * drive
            aim.y += 0.17 * drive
            aim.z -= 0.07 * strain + 0.05 * open
          }
          hand.lerp(aim, flight || unit(prepare * 3.5))
          curl = flight ? 0.93 : reel ? 0.72 : 0.12
        } else {
          hand.lerp(
            aim.set(
              s * (k === 3 ? 0.79 : 0.56 + 0.21 * open),
              flight ? 1.21 + 0.19 * open : 1.24 + 0.17 * stretch,
              (k === 3 && s > 0 ? 0.41 : -0.43) + drive * (open * 0.68 - 0.22),
            ),
            flight || smooth(prepare * 1.6),
          )
          curl = 0.16
        }
        if (k === 3 && prepare && !flight) {
          ankle.lerp(
            aim.set(s * 0.27, 0.108, s * 0.126 + 0.04),
            smooth(prepare),
          )
        }
        if (zipCast && p.ground && k !== 3) {
          ankle.lerp(
            aim.set(s * width, 0.083, (cat ? -s : s) * stagger),
            smooth(zipCast / 0.53),
          )
          toe *= 1 - smooth(zipCast / 0.53)
          knee = s * 0.62
        }
        if (flight && !p.ground) {
          const lead = s === (cat ? -1 : 1)
          ankle.lerp(
            aim.set(
              s * (width + (lead ? 0.08 : -0.08) * drive),
              lead ? 0.1 + drive * (0.47 - 0.22 * open) : 0.1 + 0.43 * drive,
              lead
                ? stagger + drive * (0.19 - 0.38 * open)
                : -stagger - drive * 0.53,
            ),
            flight,
          )
          knee = s * (lead ? 0.91 : 0.29)
          toe += ((lead ? 0.31 : 1.23) * drive - toe) * flight
        }
      }
      if (blast) {
        hand.lerp(
          aim.set(s * 0.68, s > 0 ? 0.86 : 1.96, s > 0 ? 0.12 : -0.19),
          blast,
        )
        curl = 0.1
      }
      if (hit && !down && !grabbed) hand.set(s * 0.73, 1.25, -0.21)
      if (attack) {
        strikeTargets(attack, s, hand, ankle, enemy, air || swing, k)
        if (attack.kick && s === attack.side) {
          toe = -0.38 * attack.reach
          turnout *= 0.23
        }
        curl = cat ? 0.12 : attack.a === 6 || attack.a === 7 ? 0.24 : 0.96
      }
      if (
        gripping &&
        enemy &&
        (!attack || attack.a === 7 || (s > 0 && attack.a === 14))
      ) {
        // The receiver braces with a turned shoulder. Convert the two
        // asymmetric shoulder pads from world units for this rig.
        hand.copy(enemy)
        hand.x += (s * 0.105 - 0.029) / (body.scale.x * root.scale.x)
        hand.y += 0.69 / (body.scale.y * root.scale.y) - 1.34
        hand.z -= (s > 0 ? 0.177 : 0.126) / (body.scale.z * root.scale.z)
        curl = 0.84
      }
      if (held) {
        // Aim the extended arm along the actual world-space tether.
        localPoint(hand, body, held)
          .sub(shoulder)
          .normalize()
          .multiplyScalar(
            brace
              ? 0.59 - 0.113 * weight + 0.055 * pull + 0.014 * exertion
              : heavy
                ? 0.56 - 0.12 * heave
                : 0.595 - 0.22 * winch,
          )
          .add(shoulder)
        curl = 0.93
      }
      if (riding || (k === 3 && flight)) {
        ankle.set(s * 0.27, 0.108, s * 0.126 + 0.04)
        toe = 0
        turnout = s * 0.34
      }
      if (!reset && ease < 1) {
        if (!held) hand.lerp(l.lastHand, 1 - ease)
        if (!p.ground) ankle.lerp(l.lastAnkle, 1 - ease)
      }
      l.lastHand.copy(hand)
      l.lastAnkle.copy(ankle)
      pole.set(knee, 0, 1)
      sole.setFromEuler(poseEuler.set(toe, turnout, 0))
      l.plant(hip, pelvis.quaternion, ankle, pole, sole)
      pole.set(s * 0.74, -1, -0.43)
      if (attack?.a === 13 && attack.side === s) pole.set(s * 0.52, 0, 1)
      l.reach(shoulder, shoulderQ, hand, pole)
      forearm.copy(l.fist.position).normalize()
      l.fist.quaternion.setFromUnitVectors(
        normal
          .copy(bones[s > 0 ? 'middle_01_l' : 'middle_01_r'].position)
          .normalize(),
        forearm,
      )
      for (let i = 0; i < fingers.length; i++)
        fingers[i].rotation.set(
          0.044,
          -s * (0.08 + 0.14 * curl),
          -s * curl * (i % 3 === 0 ? 1.03 : 0.85),
        )
    }
    land = max(0, land - dt)
    kickOff = max(0, kickOff - dt)
    return attack
  }
}
