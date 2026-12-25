import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { sampleAttack } from '../src/choreography.js'
import { actionDuration, contactTime, heroes, routes } from '../src/fighters.js'
import { skeletonFor, limbPairs } from '../src/anatomy.js'
import { sampleCast, traversal } from '../src/traversal.js'
import { drawCable, strand } from '../src/tethers.js'
import { bombDuration, zipDuration } from '../src/motion.js'
import { followCamera } from '../src/follow-camera.js'

const point = (b) => b.getWorldPosition(new Vector3())
const ready = {
  hp: 200,
  grip: -1,
  grippedBy: -1,
  ground: true,
  yaw: Math.PI,
  k: 0,
}
function harness(k) {
  const root = new Group(),
    body = new Group()
  root.add(body)
  root.scale.setScalar(0.52)
  if (k === 1) body.scale.set(0.97, 0.973, 0.98)
  if (k === 2) body.scale.set(1.24, 1.08, 1.17)
  const bones = skeletonFor(body, k === 1 ? 1 : k === 2 ? 2 : 0)
  const animate = traversal(
    k,
    body,
    bones,
    limbPairs(bones),
    bones.pelvis.position.y,
  )
  return { body, root, bones, animate }
}

test('all four move lists have distinct, finite contact poses with peak extension on impact', () => {
  for (const k of heroes.keys()) {
    const { animate, bones } = harness(k)
    const poses = new Set()
    for (const { action, code } of routes(k)) {
      const duration = actionDuration(action, code, k),
        contact = contactTime(action, code, k)
      const p = {
        ...ready,
        k,
        action,
        combo: code,
        ground: !['t', 'a', 'w'].includes(code[0]) && !code.includes('J'),
      }
      for (const elapsed of [
        0,
        contact * 0.52,
        contact,
        contact + 0.04,
        duration - 0.001,
      ]) {
        p.anim = duration - elapsed
        const clip = sampleAttack(p)
        assert.ok(clip)
        assert.ok(Number.isFinite(clip.reach))
        animate(p, elapsed)
        const pose = Object.values(bones).flatMap((b) => b.quaternion.toArray())
        assert.ok(pose.every(Number.isFinite))
        if (elapsed === contact) {
          assert.ok(Math.abs(clip.reach - 1) < 1e-8)
          poses.add(pose.map((n) => n.toFixed(3)).join())
        }
      }
    }
    assert.equal(poses.size, routes(k).length)
  }
})

test('planted feet stay on the floor during grounded punches, even for different rig proportions', () => {
  for (const k of heroes.keys()) {
    const { animate, bones } = harness(k)
    const p = { ...ready, k, action: 1, combo: 'M' }
    const duration = actionDuration(1, 'M', k)
    animate({ ...p, anim: duration }, 0)
    const feet = [bones.foot_l, bones.foot_r]
    const start = feet.map(point)
    for (let t = 1 / 60; t < duration; t += 1 / 60) {
      animate({ ...p, anim: duration - t }, t)
      feet.forEach((b, i) => assert.ok(point(b).distanceTo(start[i]) < 0.05))
    }
  }
})

test('both hands reach the roof edge and the lead arm follows a locked line', () => {
  for (const k of heroes.keys()) {
    const { animate, bones } = harness(k)
    const ledge = { x: 0, y: 1.09, z: 0.26 }
    animate({ ...ready, k, ledge, ground: false }, 0)
    for (const b of [bones.hand_l, bones.hand_r]) {
      const pt = point(b)
      assert.ok(Math.abs(pt.y - ledge.y) < 0.1, 'height ' + k + ' ' + pt.y)
      assert.ok(Math.abs(pt.z - ledge.z) < 0.1, 'depth ' + k + ' ' + pt.z)
    }
    if (k === 3) continue
    const rope = { x: 14, y: 25, z: 19 }
    animate({ ...ready, k, ground: false, rope }, 1)
    const arm = point(bones.upperarm_l)
    const hand = point(bones.hand_l)
    assert.ok(
      hand
        .sub(arm)
        .normalize()
        .dot(new Vector3().copy(rope).sub(arm).normalize()) > 0.998,
    )
  }
})

test('cast grows toward its captured point and never locks a tick early', () => {
  const frame = {},
    pending = { x: 14, y: 22, z: 8 }
  for (let tick = 1; tick <= 4; tick++) {
    const p = Object.freeze({ ...ready, travelTicks: tick, pending })
    sampleCast(p, frame, tick / 30)
    assert.equal(frame.anchor, pending)
    assert.equal(frame.fraction, tick / 5)
    sampleCast(p, frame, (tick + 0.5) / 30)
    assert.ok(frame.fraction > tick / 5 && frame.fraction < (tick + 1) / 5)
  }
  sampleCast({ ...ready, rope: pending }, frame, 5 / 30)
  assert.equal(frame.fraction, 1)
  assert.equal(frame.anchor, pending)
  assert.equal(frame.draw, 0)
})

test('a queued relaunch waits until the canceled strand has reeled back', () => {
  const frame = {},
    pending = { x: -6, y: 21, z: 5 }
  const retract = { x: 18, y: 11, z: 9, fraction: 0.4 }
  for (let tick = 3; tick > 0; tick--) {
    const p = {
      ...ready,
      pending,
      retractTicks: tick,
      retract,
      castQueued: true,
    }
    sampleCast(p, frame, (3 - tick) / 30)
    assert.equal(frame.anchor, retract)
    assert.equal(frame.draw, 0)
    assert.ok(Math.abs(frame.fraction - (0.4 * tick) / 3) < 1e-6)
  }
  sampleCast({ ...ready, pending, travelTicks: 1 }, frame, 0.1)
  assert.equal(frame.anchor, pending)
  assert.equal(frame.fraction, 0.2)
  assert.equal(sampleCast(ready, frame, 0.2).fraction, 0)
})

test('wind-up points to the frozen anchor and a directional zip flies low', () => {
  for (const k of heroes.keys()) {
    const { animate, bones } = harness(k)
    const p = {
      ...ready,
      k,
      travelYaw: Math.PI,
      pending: k === 3 ? null : { x: 10, y: 13, z: 20 },
    }
    animate({ ...p, travelTicks: 1 }, 0)
    const prep = point(bones.hand_l)
    animate({ ...p, travelTicks: 4 }, 0.1)
    const firing = point(bones.hand_l)
    assert.ok(firing.distanceTo(prep) > 0.06)
    if (k !== 3) {
      const arm = point(bones.upperarm_l)
      assert.ok(
        firing
          .sub(arm)
          .normalize()
          .dot(new Vector3().copy(p.pending).sub(arm).normalize()) > 0.998,
      )
    }
    animate({ ...p, ground: false, zipTicks: 8, vz: 15 }, 0.14)
    const high = point(bones.head)
    assert.ok(high.z > 0.16)
    assert.ok(high.y < 0.88)
    assert.equal(sampleCast({ ...p, zipTicks: 8 }).anchor, p.pending)
    assert.equal(sampleCast({ ...p, pending: null, zipTicks: 8 }).anchor, null)
  }
})

test('a zip plants both feet, extends the firing hand, reels in and opens into flight', () => {
  for (const k of heroes.keys()) {
    const { animate, bones } = harness(k)
    const p = {
      ...ready,
      k,
      vz: 6,
      pending: k === 3 ? null : { x: 0, y: 7, z: 26 },
    }
    animate(p, 0)
    const height = point(bones.pelvis).y
    animate({ ...p, travelTicks: 4, zipPending: true }, 0.1)
    const loaded = point(bones.pelvis).y
    assert.ok(loaded < height - 0.1)
    for (const foot of [bones.foot_l, bones.foot_r])
      assert.ok(point(foot).y < 0.078)
    const frame = {}
    let reached = 0
    for (let i = 0; i < zipDuration; i++) {
      const time = (4 + i) / 30
      const actor = { ...p, ground: false, zipTicks: zipDuration - i }
      sampleCast(actor, frame, time)
      animate(actor, time, null, null, frame)
      assert.equal(frame.zip, (zipDuration - i) / zipDuration)
      if (k === 3) continue
      const reach = point(bones.hand_r).distanceTo(point(bones.upperarm_r))
      if (i === 0) reached = reach
      if (i === 3) assert.ok(reach < reached - 0.035)
      if (i === 7) {
        assert.ok(reach > reached - 0.035)
        assert.ok(point(bones.pelvis).y > loaded + 0.11)
        assert.ok(point(bones.hand_r).z > point(bones.head).z)
      }
    }
    sampleCast({ ...p, retractTicks: 3, retract: p.pending }, frame, 0.6)
    assert.ok(frame.zipReturn)
    assert.equal(frame.side, -1)
  }
})

test('loaded lines lower the hips and draw both wrists in as the rider settles', () => {
  for (const k of [0, 1, 2]) {
    const { animate, bones } = harness(k)
    const p = {
      ...ready,
      k,
      ground: false,
      braking: true,
      rope: { x: -18, y: 11, z: 2, age: 0 },
      brace: { x: 21, y: 9, z: 4 },
    }
    const reach = (side) =>
      point(bones['hand_' + side]).distanceTo(point(bones['upperarm_' + side]))
    animate(p, 0)
    const extended = [reach('l'), reach('r')]
    const hips = point(bones.pelvis).y
    for (let f = 1; f <= 48; f++) {
      p.rope.age = f / 60
      animate(p, f / 60)
      if (f === 15) assert.ok(point(bones.pelvis).y < hips - 0.045)
    }
    assert.ok(
      reach('l') < extended[0] - 0.035 && reach('r') < extended[1] - 0.035,
    )
    assert.ok(Math.abs(point(bones.pelvis).y - hips) < 0.02)
  }
})
test('both brake strands cast and reel together with each hand pointing at its own hook', () => {
  const right = { x: -18, y: 11, z: 2 },
    left = { x: 21, y: 9, z: 4 }
  for (const k of [0, 1, 2]) {
    const { animate, bones } = harness(k)
    const p = { ...ready, k, ground: false, braking: true, brace: left }
    const frame = sampleCast({ ...p, pending: right, travelTicks: 2 })
    assert.equal(frame.fraction, 0.4)
    assert.equal(frame.brace, left)
    const actor = { ...p, rope: right }
    sampleCast(actor, frame, 0.1)
    animate(actor, 0.1, null, null, frame)
    for (const [side, end] of [
      ['r', right],
      ['l', left],
    ]) {
      const wrist = point(bones['hand_' + side]),
        arm = point(bones['upperarm_' + side])
      assert.ok(
        wrist
          .sub(arm)
          .normalize()
          .dot(new Vector3().copy(end).sub(arm).normalize()) > 0.998,
      )
    }
    sampleCast(
      {
        ...ready,
        k,
        retractTicks: 2,
        retract: { ...right, fraction: 1 },
        retractBrace: left,
      },
      frame,
      0.13,
    )
    assert.equal(frame.fraction, 2 / 3)
    assert.equal(frame.brace, left)
    assert.equal(frame.side, -1)
    sampleCast(ready, frame, 0.26)
    assert.ok(!frame.brace && !frame.anchor)
  }
})

test('webbing, grapnel and tendril reach the captured point without leaving their sockets', () => {
  const camera = new PerspectiveCamera(60, 1.5)
  camera.position.set(0, 1, 4)
  camera.updateMatrixWorld()
  const socket = new Group()
  socket.position.set(0.2, 0.6, 0.5)
  const end = new Vector3(12, 18, -14)
  for (const k of [0, 1, 2]) {
    const line = strand(k)
    const n = [4, 5, 8][k]
    const positions = line.geometry.attributes.position
    const center = (i) => {
      const v = new Vector3()
      for (let j = 0; j < n; j++)
        v.add(new Vector3().fromBufferAttribute(positions, i + j))
      return v.divideScalar(n)
    }
    for (const fraction of [0.2, 0.6, 1]) {
      drawCable(
        line,
        socket,
        end,
        { fraction, draw: fraction },
        1,
        camera,
        720,
        true,
        0.1,
      )
      assert.ok(line.visible)
      const tip = socket.position.clone().lerp(end, fraction)
      assert.ok(center(0).distanceTo(socket.position) < 0.002)
      assert.ok(center(positions.count - n).distanceTo(tip) < 0.002)
      if (k === 1) assert.ok(line.hook.position.distanceTo(tip) < 0.001)
    }
    const snapshot = positions.array.slice()
    drawCable(line, socket, end, { fraction: 1 }, 1, camera, 720, true, 0.34)
    if (k === 2) assert.notDeepEqual(positions.array, snapshot)
    else assert.deepEqual(positions.array, snapshot)
    drawCable(line, socket, null, { fraction: 0 }, 1, camera, 720, true, 0.6)
    assert.ok(!line.visible)
    line.geometry.dispose()
  }
})

test('the glider rider braces over the deck and drops the canister hand at ignition', () => {
  const { animate, bones } = harness(3)
  const p = { ...ready, k: 3, gliding: true, ground: false }
  animate(p, 0)
  const before = point(bones.pelvis).y
  const boot = point(bones.foot_l)
  animate({ ...p, bombTicks: bombDuration }, 0.05)
  assert.ok(point(bones.pelvis).y < before - 0.05)
  assert.ok(point(bones.hand_l).y < point(bones.hand_r).y - 0.24)
  assert.ok(point(bones.foot_l).distanceTo(boot) < 0.015)
})

test('board boots stay in deck space through a bank and a flare', () => {
  const { body, animate, bones } = harness(3)
  const deck = (foot) => body.worldToLocal(point(foot))
  const p = { ...ready, k: 3, gliding: true, ground: false }
  animate(p, 0)
  const feet = [bones.foot_l, bones.foot_r]
  const start = feet.map(deck)
  for (const direction of [-1, 1, 0]) {
    animate({ ...p, bank: direction, braking: true }, 0.03)
    feet.forEach((b, i) => assert.ok(deck(b).distanceTo(start[i]) < 0.015))
  }
  animate({ ...p, gliding: false, bank: 1 }, 0.1)
  assert.equal(body.rotation.z, 0)
})

test('camera preserves manual aim and removes speed effects with reduced motion', () => {
  const camera = new PerspectiveCamera(60, 1.5)
  let wall = false
  const frame = followCamera(camera, (_x, z) => (wall && z >= 1 ? 20 : 0), -1.1)
  const point = new Vector3()
  const still = { id: 0, vx: 0, vy: 0, vz: 0 }
  const run = { ...still, vx: 12, vz: 12 }
  frame(still, point, 0.38, 0.15, 1 / 60, true, true)
  const initial = camera.position.clone(),
    fov = camera.fov
  frame(run, point, 0.38, 0.15, 1 / 60, true, false)
  assert.ok(camera.position.distanceTo(initial) < 0.0001)
  assert.equal(camera.fov, fov)
  const heading = camera.getWorldDirection(new Vector3())
  wall = true
  frame(run, point, 0.38, 0.15, 1 / 60, false, false)
  assert.ok(camera.position.z < 1)
  assert.ok(heading.dot(camera.getWorldDirection(new Vector3())) > 0.9999)
  wall = false
  frame(run, point, 0.38, 0.15, 1 / 60, false, false)
  assert.ok(camera.position.z > 1 && camera.position.z < initial.z)
})

test('grips meet the other fighter at the shoulder across all sixteen matchups', () => {
  for (const k of heroes.keys())
    for (const enemy of heroes.keys()) {
      const holder = harness(k),
        victim = harness(enemy)
      victim.root.position.z = 0.57
      victim.root.rotation.y = Math.PI
      holder.animate({ ...ready, k, grip: 1 }, 0, victim.root.position)
      victim.animate({ ...ready, k: enemy, grippedBy: 0 }, 0)
      for (const [wrist, chest] of [
        ['hand_l', 'upperarm_r'],
        ['hand_r', 'upperarm_l'],
      ]) {
        const a = point(holder.bones[wrist]),
          b = point(victim.bones[chest])
        const gap = a.distanceTo(b)
        assert.ok(
          gap <= 0.1,
          'holder ' + k + ' victim ' + enemy + ' ' + wrist + ' gap ' + gap,
        )
      }
    }
})

test('submerging keeps the camera underwater and clear of the swimmer', () => {
  const camera = new PerspectiveCamera(60, 1.5)
  const frame = followCamera(camera, () => 0, -1.1)
  const submerged = new Vector3(0, -3.7, 0)
  const shown = frame(
    { id: 1, vx: 0, vy: 0, vz: 0, swimming: true },
    submerged,
    0,
    0.92,
    1 / 60,
    false,
    true,
  )
  assert.equal(shown, true)
  assert.ok(camera.position.y < -1.1)
  assert.ok(camera.position.distanceTo(submerged) > 0.6)
})

test('vault releases the two handholds in sequence, then settles into a ground stance', () => {
  const { root, bones, animate } = harness(0)
  const edge = { x: 0, y: 1.09, z: 0.26 }
  animate({ ...ready, ground: false, ledge: edge }, 0)
  root.position.set(0, 0.24, 0)
  animate(ready, 0.06, null, { edge, phase: 0.27 })
  for (const b of [bones.hand_l, bones.hand_r]) {
    const p = point(b)
    assert.ok(Math.abs(p.y - edge.y) < 0.1)
    assert.ok(Math.abs(p.z - edge.z) < 0.1)
  }
  root.position.set(0, edge.y, 0.73)
  animate(ready, 0.22)
  assert.ok(point(bones.foot_l).y < edge.y + 0.1)
})

test('a canceled glider deployment folds back from its visible width without an anchor', () => {
  const p = { ...ready, k: 3, pending: null }
  const frame = sampleCast({ ...p, travelTicks: 2 })
  const partial = frame.fraction
  for (let tick = 3; tick > 0; tick--) {
    sampleCast({ ...p, retractTicks: tick }, frame, (4 - tick) / 30)
    assert.ok(!frame.anchor)
    assert.equal(frame.fraction, partial * (tick / 3))
  }
  assert.equal(sampleCast({ ...p, gliding: true }).fraction, 1)
})
