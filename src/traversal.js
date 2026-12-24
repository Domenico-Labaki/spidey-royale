import * as T from 'three'
import { technique, limbs } from './choreography.js'
import { actionDuration } from './fighters.js'
import { clamp } from './island.js'
const { sin, cos, PI, exp, hypot, max, min } = Math
const mix = (a, b, f) => a + (b - a) * f
const smooth = (f) => f * f * (3 - 2 * f)

// Cadence, shoulder width, stride length, forward pitch, landing compression,
// elbow sweep, breathing and swim cadence. Values are independent of gameplay.
const profiles = [
  [16.6, 0.155, 0.46, 0.218, 0.31, 0.99, 2.32, 6.78],
  [18.4, 0.115, 0.49, 0.159, 0.25, 0.77, 2.08, 7.31],
  [13.8, 0.34, 0.415, 0.347, 0.38, 1.13, 2.84, 5.44],
  [15.7, 0.238, 0.431, 0.205, 0.294, 0.83, 2.52, 6.09],
  [14.9, 0.18, 0.395, 0.162, 0.237, 0.82, 2.1, 6.12],
]

// A two-link chain solved in the bone parent's coordinates. Targets and
// bend directions are expressed in the unscaled model's coordinate system.
// Reuse all scratch vectors so animating a full room creates no vector garbage.
function solver(body) {
  const a = new T.Vector3(),
    axis = new T.Vector3(),
    elbow = new T.Vector3(),
    n = new T.Vector3()
  const parent = new T.Quaternion(),
    inverse = new T.Quaternion()
  return (upper, lower, end, x, y, z, px, py, pz) => {
    a.copy(upper.position)
    parent.identity()
    for (let p = upper.parent; p && p !== body; p = p.parent) {
      a.applyQuaternion(p.quaternion).add(p.position)
      parent.premultiply(p.quaternion)
    }
    inverse.copy(parent).invert()
    axis.set(x, y, z).sub(a).applyQuaternion(inverse)
    const l = lower.position.length(),
      r = end.position.length(),
      d = clamp(axis.length(), Math.abs(l - r) + 0.001, l + r - 0.0004)
    axis.normalize()
    const along = (d * d + l * l - r * r) / (2 * d),
      across = Math.sqrt(max(0, l * l - along * along))
    elbow.set(px, py, pz).applyQuaternion(inverse)
    elbow
      .addScaledVector(axis, -axis.dot(elbow))
      .normalize()
      .multiplyScalar(across)
      .addScaledVector(axis, along)
    axis.multiplyScalar(d).sub(elbow)
    upper.quaternion.setFromUnitVectors(
      n.copy(lower.position).normalize(),
      elbow.normalize(),
    )
    lower.quaternion.setFromUnitVectors(
      n.copy(end.position).normalize(),
      axis.normalize(),
    )
    lower.quaternion.premultiply(inverse.copy(upper.quaternion).invert())
    // Keep the contact orientation independent from the folding limb.
    end.quaternion
      .copy(parent)
      .multiply(upper.quaternion)
      .multiply(lower.quaternion)
      .invert()
  }
}
export function traversal(k, body, bones, sides, baseHeight) {
  const [cadence, width, stride, pitch, sink, sweep, respiration, freestyle] =
    profiles[k]
  const {
    pelvis,
    spine_01: waist,
    spine_02: chest,
    spine_03: shoulders,
    neck_01: neck,
    head,
  } = bones
  const reach = solver(body)
  const palm = new T.Vector3(),
    target = new T.Vector3()
  const tracked = [pelvis, waist, chest, shoulders, neck, head]
  for (const { arm, fore, fist, leg, shin, foot } of sides)
    tracked.push(arm, fore, fist, leg, shin, foot)
  const last = tracked.map(() => new T.Quaternion())
  const prev = new T.Vector3(),
    turn = new T.Quaternion(),
    euler = new T.Euler()
  const rotate = (joint, x, y, z) =>
    joint.quaternion.premultiply(turn.setFromEuler(euler.set(x, y, z, 'ZXY')))
  let clock = -1,
    cad = 0,
    steps = 0,
    swim = 0,
    run = 0,
    impact = 0,
    drop = 0,
    rolled = 0,
    bank = 0,
    previousGround = true,
    previousClimb = false,
    vault = 0
  return (p, t) => {
    const fresh = clock < 0 || t - clock > 0.275,
      dt = fresh ? 1 / 60 : clamp(t - clock, 0, 0.115)
    clock = t
    const speed = hypot(p.vx, p.vz),
      vy = p.vy || 0,
      yaw = p.yaw || 0
    const side = p.vx * cos(yaw) + p.vz * sin(yaw),
      front = p.vx * sin(yaw) - p.vz * cos(yaw)
    const wet = !!p.swimming,
      climbing = !!p.climbing,
      ground = p.ground && !wet && !climbing
    const rope = !!p.rope && !wet && !climbing
    const air = !ground && !wet && !climbing
    const ride = k === 3 && (air || p.gliding) && !wet && !climbing
    const down = k === 4 && p.hp === 0 && p.downBy >= 0
    const a = p.action || 0,
      phase = clamp(1 - (p.anim || 0) / actionDuration(a, p.combo), 0, 1)
    const move =
      a && a < 7 && !wet && !climbing && !down
        ? technique(p.combo, k, phase, air)
        : null
    const beat =
      smooth(clamp(phase / 0.162, 0, 1)) *
      smooth(clamp((1 - phase) / 0.575, 0, 1))
    const attack = a ? beat : 0,
      breath = sin(t * respiration + k + 0.25 * (p.id || 0))
    const pace = clamp(speed / 9.5, 0, 1)
    const approach = 1 - exp(-dt * 14)
    if (!fresh && ground && !previousGround)
      impact = clamp(Math.abs(drop) / 33, 0.16, 1)
    if (!climbing && previousClimb && air) vault = 1
    previousClimb = climbing
    previousGround = ground
    drop = vy
    impact *= exp(-dt * 8.1)
    vault *= exp(-dt * 6)
    run = mix(run, ground && !a ? pace : 0, approach)
    if (ground)
      cad +=
        dt * cadence * (0.27 + 0.73 * Math.sqrt(pace)) * (front < -0.5 ? -1 : 1)
    if (climbing) steps += dt * cadence * clamp(vy / 15, 0.39, 1.17)
    if (wet) swim += dt * freestyle * (0.44 + 0.61 * pace)
    const wave = sin(cad),
      stroke = sin(swim),
      scull = clamp(speed / 4, 0, 1)
    const tuck = impact * sink,
      tilt = clamp(side / 31, -0.83, 0.83)
    bank = mix(bank, tilt, approach)
    rolled = mix(rolled, clamp((-vy - 9) / 37, 0, 1), approach)
    const idle = k === 2 ? 0.083 : k === 0 ? 0.044 : 0.029
    pelvis.position.set(
      0.021 * breath + run * 0.036 * wave,
      baseHeight -
        idle +
        0.009 * breath -
        tuck -
        run * (0.047 + 0.052 * cos(cad * 2)),
      0.006,
    )
    pelvis.rotation.set(0.019, run * wave * 0.13, -0.041 * run * wave)
    waist.rotation.set(
      0.024 +
        (k === 2 ? 0.147 : k === 0 ? 0.083 : 0) +
        run * pitch +
        tuck * 0.92,
      0,
      0.018 * breath,
    )
    chest.rotation.set(
      0.011 + 0.018 * breath,
      run * wave * 0.17 + 0.039 * breath,
      -bank * 0.116,
    )
    shoulders.rotation.set(
      k === 2 ? 0.094 : 0.017,
      run * wave * 0.091,
      k === 1 ? 0.05 : 0,
    )
    neck.rotation.set(-0.04 - 0.63 * run * pitch, 0, 0)
    head.rotation.set(
      -0.018 - 0.47 * tuck - 0.1 * run + 0.012 * breath,
      k === 1 ? 0.075 * sin(0.73 * t) : -0.17 * wave * run,
      -0.02 * breath,
    )
    if (air) {
      pelvis.position.y = baseHeight - 0.14
      pelvis.rotation.set(
        0.29 + 0.96 * rolled - 0.32 * clamp(vy / 28, 0, 1),
        0.16 * wave,
        -bank * 0.61,
      )
      waist.rotation.x = 0.09 + 0.23 * vault
      chest.rotation.y = 0.21 - 0.18 * bank
      neck.rotation.x = -0.23 - 0.46 * rolled
      head.rotation.x = -0.16 * rolled
      if (rope) {
        const forward =
          (p.rope.x - p.x) * sin(yaw) - (p.rope.z - p.z) * cos(yaw)
        const lateral =
          (p.rope.x - p.x) * cos(yaw) + (p.rope.z - p.z) * sin(yaw)
        pelvis.rotation.set(
          -0.41 -
            0.37 * clamp(vy / 29, -1, 1) +
            0.008 * clamp(forward, -36, 36),
          -0.22,
          -bank * 0.38 + 0.36 * clamp(lateral / 28, -1, 1),
        )
        waist.rotation.x = 0.083
        chest.rotation.y = 0.36
        neck.rotation.x = 0.02 - 0.21 * clamp(-vy / 25, 0, 1)
        head.rotation.y = -0.21
      }
    }
    if (ride) {
      pelvis.position.y = 0.94 + 0.018 * sin(t * 3.2)
      pelvis.rotation.set(0.036, -0.17, 0.065 * bank)
      waist.rotation.x = 0.13 + 0.19 * pace
      shoulders.rotation.z = 0.24 * bank
      chest.rotation.y = 0.19 + 0.15 * bank
      neck.rotation.x = -0.18
    }
    if (climbing) {
      pelvis.position.set(
        0.086 * sin(steps),
        baseHeight - 0.11 + 0.034 * cos(2 * steps),
        -0.057,
      )
      pelvis.rotation.set(0.12, 0.22 * sin(steps), 0.075 * sin(steps))
      waist.rotation.set(0.087, -0.15 * sin(steps), 0)
      chest.rotation.set(0.057, -0.28 * sin(steps), -0.148 * sin(steps))
      shoulders.rotation.set(0, -0.12 * sin(steps), 0)
      neck.rotation.set(-0.42, 0, 0)
      head.rotation.set(-0.18, 0.12 * sin(steps), 0)
    }
    if (wet) {
      const heave =
        0.049 * sin((p.x * 0.35 + p.z * 0.94) * 1.9 + 1.39 * t) +
        0.031 * sin((-p.x * 0.61 + p.z * 0.8) * 3.1 - 1.78 * t) +
        0.066 * sin((p.x * 0.86 + p.z * 0.52) * 0.71 + 1.31 * t)
      // Divide out the parent transforms so body heave matches the physical
      // wave amplitude even for characters of different heights.
      const depth =
        mix(-0.375, -0.114, scull) +
        heave / (body.scale.y * body.parent.scale.y)
      pelvis.position.set(0.038 * stroke, depth + 0.041 * cos(swim * 2), 0)
      pelvis.rotation.set(
        mix(0.29, k === 2 ? 1.08 : 1.137, scull),
        0.22 * stroke * scull,
        0,
      )
      waist.rotation.set(0.046, 0.12 * stroke * scull, 0)
      chest.rotation.set(-0.07, 0.18 * stroke * scull, 0)
      shoulders.rotation.set(0, 0.085 * stroke * scull, 0)
      neck.rotation.set(-0.18 - 0.42 * scull, -0.18 * stroke, 0)
      head.rotation.set(
        -0.16 - 0.226 * scull,
        0.51 * max(0, -stroke) * scull,
        0,
      )
    }
    if (move) {
      pelvis.position.y -= move.sink
      pelvis.rotation.x = mix(pelvis.rotation.x, 0, move.weight) + move.spinX
      pelvis.rotation.y += move.hip + move.spinY
      pelvis.rotation.z += move.roll + move.spinZ
      chest.rotation.y += move.yaw * 0.6
      shoulders.rotation.y += move.yaw * 0.4
      waist.rotation.x += move.lean
      neck.rotation.y -= 0.49 * move.yaw
      neck.rotation.x -= 0.35 * move.lean
    } else if (a && !wet && !climbing) {
      if (a === 3) pelvis.rotation.y += 2 * PI * smooth(phase)
      if (a === 8) {
        if (k === 2) waist.rotation.x += 0.68 * attack
        else if (k === 3) chest.rotation.z += 0.83 * attack
        else if (k === 1) pelvis.rotation.z += PI * 2 * smooth(phase)
        else pelvis.rotation.x += PI * 2 * smooth(phase)
      }
      const side = a === 2 ? 1 : -1
      chest.rotation.y += side * attack * (k === 2 ? 0.71 : 0.51)
      shoulders.rotation.y += side * attack * 0.31
      waist.rotation.x += attack * (a === 4 ? -0.28 : a === 5 ? 0.58 : 0.16)
      if (a === 7 && k === 1) pelvis.rotation.y += 2 * PI * smooth(phase)
      if (a === 7 && k === 2) pelvis.position.y -= 0.26 * attack
    }
    if (p.hit && !wet) {
      chest.rotation.x -= 0.375
      head.rotation.x -= 0.18
    }
    if (down) {
      pelvis.position.y = baseHeight - 0.41
      waist.rotation.x = 0.29
      chest.rotation.x = 0.26
      head.rotation.x = 0.57
    }
    for (const {
      s,
      arm,
      fore,
      fist,
      leg,
      shin,
      foot,
      armQ,
      foreQ,
      legQ,
      calfQ,
      fingers,
    } of sides) {
      const left = s > 0,
        step = wave * s,
        lift = max(0, s * cos(cad))
      let ax = 0.14 + step * run * sweep,
        az = s * (width + 0.025 * breath + 0.09 * run),
        twist = s * 0.17
      let bend = -0.41 - run * (0.832 + 0.2 * step) - tuck
      let lx = -0.21 - 0.88 * run * step,
        knee = 0.29 + run * lift * 1.13,
        stance = s * width
      if (air) {
        const pump = clamp(vy / 31, -1, 1)
        ax = (left ? -0.68 : 0.47) + 0.77 * rolled + 0.24 * bank * s
        az =
          s *
          ((k === 1 ? 1.43 : k === 2 ? 0.84 : 1.14) -
            0.57 * rolled +
            0.086 * sin(t * 4.83 + s))
        bend = -0.33 - (k === 2 ? 0.52 : 0.07)
        lx = mix(left ? 0.19 : -1.45, 0.17, rolled) - 0.34 * pump
        knee = mix(left ? 0.98 : 1.67, 0.21, rolled) + 0.16 * pump
        stance = s * (0.4 - 0.23 * rolled)
        if (rope) {
          ax = left ? -2.69 : 0.89 + 0.32 * pump
          az = left ? 0.19 : s * (0.57 + 0.24 * pump)
          bend = left ? -0.18 : -0.73
          lx = (left ? -0.49 : -1.24) - 0.61 * pump
          knee = (left ? 0.71 : 1.19) + 0.42 * pump
          stance = s * (0.26 + 0.16 * pump)
        }
      }
      if (ride) {
        lx = -0.742 + 0.086 * s * bank
        knee = 1.14 - 0.073 * s * bank
        stance = 0.36 * s
        ax = (left ? -0.39 : 0.51) + 0.27 * bank
        az = s * (left ? 0.88 : 1.15) + 0.24 * bank + 0.086 * sin(3.12 * t)
        bend = left ? -0.89 : -0.41
        twist = s * (left ? 0.65 : 0.37)
      }
      if (wet) {
        const kick = sin(swim * 3) * s
        lx = mix(-0.47 + 0.24 * kick, 0.135 + 0.208 * kick, scull)
        knee = mix(0.97 - 0.41 * kick, 0.225 + 0.174 * cos(swim * 3) * s, scull)
        stance = s * mix(0.41, 0.09, scull)
      }
      if (move) {
        const pose = limbs(move, s, air, k)
        const weight = move.weight
        ax = mix(ax, pose.arm, weight)
        az = mix(az, pose.spread, weight)
        twist = mix(twist, pose.twist, weight)
        bend = mix(bend, pose.elbow, weight)
        lx = mix(lx, pose.thigh, weight)
        knee = mix(knee, pose.knee, weight)
        stance = mix(stance, pose.outward, weight)
      } else if (a && !wet && !climbing) {
        const lead = left === (a !== 2)
        if (a === 1 || a === 2 || a === 6) {
          const hook =
            k === 2 ? 0.32 * attack : k === 1 ? -0.28 * sin(phase * PI * 2) : 0
          ax = mix(ax, lead ? -1.49 - hook : -0.19, attack)
          az = mix(
            az,
            lead
              ? s *
                  (k === 1
                    ? 0.36 + 0.48 * cos(phase * PI)
                    : k === 2
                      ? 0.46
                      : 0.18)
              : s * 0.48,
            attack,
          )
          bend = mix(bend, lead ? -0.08 : -1.54, attack)
        } else if (a === 3) {
          lx = mix(lx, left ? -0.27 : -1.816, attack)
          knee = mix(knee, left ? 0.77 : 0.068, attack)
          stance = mix(stance, s * (k === 1 ? 0.45 : 0.23), attack)
          az = s * 1.15
        } else if (a === 4) {
          ax = mix(ax, left ? -2.47 : 0.45, attack)
          bend = left ? -0.63 : -1.26
        } else if (a === 5) {
          ax = -2.65 + 2.29 * smooth(phase)
          bend = -0.31
        } else if (a === 7) {
          az = s * mix(0.36, k === 2 ? 1.47 : 1.91, attack)
          ax = k === 3 && left ? -1.47 : -0.38
          bend = -0.34
          if (k === 2) {
            ax = -1.82 * attack
            az = s * (1.31 - 0.91 * attack)
            bend = -0.59
          }
          if (k === 0) {
            ax = left ? -1.68 : 0.89
            az = s * 0.59
            lx = left ? -0.16 : -1.55
            knee = left ? 0.38 : 1.77
          }
          if (k === 1) {
            lx = left ? -1.69 : -0.32
            knee = left ? 0.15 : 0.49
            stance = s * 0.43
          }
        } else if (a === 8 && !ride) {
          lx = -1.44 * attack
          knee = 1.72 * attack
          ax = -0.53
          bend = -1.32
        }
      }
      if (down) {
        ax = -0.07
        az = s * 0.22
        bend = -0.55
        lx = left ? -0.18 : -1.49
        knee = left ? 1.86 : 1.51
        stance = s * 0.24
      }
      arm.quaternion.copy(armQ)
      rotate(arm, ax, twist, az)
      fore.quaternion.copy(armQ).multiply(foreQ)
      rotate(fore, bend, s * 0.04, 0)
      fore.quaternion.premultiply(turn.copy(armQ).invert())
      leg.quaternion.copy(legQ)
      rotate(leg, lx, 0, stance)
      shin.quaternion.copy(calfQ)
      rotate(shin, knee, 0, 0)
      foot.rotation.set(
        wet ? 0.71 : air && !ride ? 0.35 : -(lx + knee) * 0.74,
        s * 0.13,
        -stance * 0.56,
      )
      fist.rotation.set(0.02, -s * 0.09, -s * 0.046)
      if (ground && !down && !a && !ride) {
        const gait = run * step * stride
        const sideways = clamp(side / max(0.5, speed), -1, 1)
        const z =
          gait * (1 - 0.68 * Math.abs(sideways)) +
          0.112 * s * (1 - run) +
          tuck * 0.19
        const y = 0.097 + lift * lift * run * 0.341
        reach(
          leg,
          shin,
          foot,
          s * (0.165 + width * 0.28 + tuck * 0.39) - sideways * gait * 0.58,
          y,
          z,
          s * (0.3 + tuck * 2),
          0.08,
          1,
        )
        foot.quaternion.multiply(
          turn.setFromEuler(euler.set(run * lift * 0.46, s * 0.148, 0)),
        )
      }
      if (climbing) {
        const pull = sin(steps) * s,
          release = max(0, cos(steps) * s)
        reach(
          arm,
          fore,
          fist,
          s * (0.315 + width * 0.47 + 0.08 * release),
          pelvis.position.y + 0.67 + 0.314 * pull,
          0.392 / body.scale.z - 0.17 * release,
          s,
          -0.25,
          -0.69,
        )
        fist.quaternion.multiply(
          turn.setFromUnitVectors(
            palm.set(0.446 * s, -0.48, 0.79).normalize(),
            target.set(0.21 * s, 0.97, 0.07).normalize(),
          ),
        )
        reach(
          leg,
          shin,
          foot,
          s * (0.214 + width * 0.34),
          pelvis.position.y - 0.539 - 0.265 * pull,
          0.25 - 0.09 * max(0, -s * cos(steps)),
          s,
          0.28,
          0.34,
        )
        foot.quaternion.multiply(
          turn.setFromEuler(euler.set(0.18, 0.09 * s, 0.26 * s)),
        )
      } else if (wet) {
        const cycle = swim + (left ? 0 : PI),
          u = sin(cycle),
          swing = cos(cycle)
        const recovery = max(0, swing),
          spread = 0.36 + 0.305 * (1 - u * u)
        const handY = 0.038 + 0.367 * recovery + 0.47 * min(0, swing)
        reach(
          arm,
          fore,
          fist,
          s * mix(0.55 + 0.15 * u, spread, scull),
          mix(-0.132 + 0.08 * swing, handY, scull),
          mix(0.26 + 0.21 * swing, 0.55 + 0.576 * u, scull),
          s,
          0.81 * recovery,
          -0.25,
        )
        fist.quaternion.multiply(
          turn.setFromEuler(euler.set(0.36 - 0.74 * u, -s * 0.29, s * 0.13)),
        )
      } else if (rope && left && !a) {
        const x = p.rope.x - p.x,
          y = p.rope.y - p.y,
          z = p.rope.z - p.z
        const scale = 0.77 / max(0.01, hypot(x, y, z))
        reach(
          arm,
          fore,
          fist,
          0.191 - scale * (x * cos(yaw) + z * sin(yaw)),
          pelvis.position.y + 0.49 + scale * y,
          scale * (x * sin(yaw) - z * cos(yaw)),
          1,
          -0.26,
          -0.29,
        )
        fist.quaternion.multiply(
          turn.setFromEuler(euler.set(-1.48, -0.31, 0.16)),
        )
      }
      for (let i = 0; i < fingers.length; i++) {
        const folded =
          !(wet || climbing) &&
          (a || k === 0 || (k === 3 && left) || (rope && left) || run > 0.37)
        fingers[i].rotation.set(
          0.08,
          -s * (folded ? 0.27 : 0.05),
          -s * (folded ? 0.86 : 0.092),
        )
      }
    }
    // Smooth absolute poses across network snapshots, including the land/water
    // handoff. Quaternion interpolation takes the short path around the seam.
    const blend = fresh
      ? 1
      : 1 - exp(-dt * (a ? 46 : climbing || ground ? 36 : 23))
    for (let i = 0; i < tracked.length; i++) {
      const joint = tracked[i]
      last[i].slerp(joint.quaternion, blend)
      joint.quaternion.copy(last[i])
    }
    prev.lerp(pelvis.position, wet || fresh ? 1 : blend)
    pelvis.position.copy(prev)
  }
}
