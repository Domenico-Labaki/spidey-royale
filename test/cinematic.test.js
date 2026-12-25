import test from 'node:test'
import assert from 'node:assert/strict'
import { FogExp2, Scene, PerspectiveCamera, Vector3 } from 'three'
import { accents, chainPower, weather, trails } from '../src/cinematic.js'
import { followCamera } from '../src/follow-camera.js'

test('storm follows horizontal damage bounds at any height, clears in roam and leaves a static warning with reduced motion', () => {
  const scene = new Scene()
  scene.fog = new FogExp2(0xb4cfdf, 0.00194)
  const base = scene.fog.clone()
  const storm = weather(scene)
  const [wall, rain] = scene.children
  const g = { mode: 'royale', ring: { x: 10, z: 12, r: 16 } }
  const p = { x: 26, y: 650, z: 12 }
  const update = (motion = true) => storm.update(g, p, 99, 1 / 60, motion, true)
  assert.equal(update(), 0)
  assert.ok(wall.visible && !rain.visible)
  assert.equal(wall.position.y, p.y)
  p.x += 0.01
  assert.equal(update(), 1)
  assert.ok(rain.visible)
  assert.equal(update(false), 1)
  assert.ok(!rain.visible)
  assert.notEqual(scene.fog.color.getHex(), base.color.getHex())
  p.y = 0
  assert.equal(update(), 1)
  assert.ok(scene.fog.density > base.density)
  g.ring.r = 0
  p.x = g.ring.x
  assert.equal(update(), 1)
  assert.ok(!wall.visible)
  g.mode = 'roam'
  assert.equal(update(), 0)
  assert.ok(!wall.visible && !rain.visible)
  assert.equal(scene.fog.density, base.density)
  assert.ok(scene.fog.color.equals(base.color))
})

test('a chained finisher has stronger contact and the impulse decays without changing player aim', () => {
  const fx = accents(null)
  const a = { combo: 'M', action: 1, id: 0, yaw: 0.28 }
  const b = { x: 1, y: 1, z: 1, id: 1 }
  const camera = new PerspectiveCamera()
  const frame = followCamera(camera, () => 0, -1.1)
  const current = { id: 0, vx: 0, vy: 0, vz: 0 }
  const position = new Vector3(0, 12, 0)
  const step = (reduce = false) =>
    frame(current, position, 0.28, 0.17, 1 / 60, reduce, false, fx.lens(1 / 60))
  step()
  const heading = camera.getWorldDirection(new Vector3())
  const baseline = camera.fov
  fx.burst(b, 0, false, a)
  step()
  const opening = camera.fov
  assert.ok(opening < baseline)
  assert.equal(chainPower({ combo: 'MNJM' }), 0.75)
  a.combo = 'MNJMN'
  fx.burst(b, 0, false, a)
  step()
  assert.ok(camera.fov < opening)
  for (let i = 0; i < 60; i++) step()
  assert.ok(Math.abs(camera.fov - baseline) < 0.001)
  current.zipTicks = 10
  step()
  assert.ok(camera.fov > baseline)
  assert.ok(camera.getWorldDirection(new Vector3()).dot(heading) > 0.999999)
  step(true)
  assert.equal(camera.fov, baseline)
})

test('trails begin at animated limb positions, clear on camera jumps and share one draw across both feet', () => {
  const scene = new Scene()
  const trace = trails(scene)
  const camera = new PerspectiveCamera()
  camera.position.set(0, 1, 5)
  const actor = { k: 0, zipTicks: 6 }
  const model = {
    root: { visible: true },
    socket: (s, kick) => ({
      getWorldPosition: (tip) => tip.set(s, kick ? 0 : 1, actor.zipTicks),
    }),
  }
  const [mesh] = scene.children
  const position = mesh.geometry.getAttribute('position')
  trace.sample(model, actor, null, camera, 0, 1, true)
  assert.ok(!mesh.visible)
  actor.zipTicks--
  trace.sample(model, actor, null, camera, 0.04, 1, false)
  assert.ok(mesh.visible)
  assert.equal(position.getX(1), -1)
  assert.equal(position.getZ(1), 5)
  assert.equal(position.getZ(4), 6)
  assert.ok(mesh.material.depthTest && !mesh.material.depthWrite)
  const flight = mesh.geometry.drawRange.count
  const clip = { a: 1, side: 1, kick: false, reach: 1 }
  actor.combo = 'M'
  trace.sample(model, actor, clip, camera, 0.08, 1, false)
  assert.ok(!mesh.visible)
  trace.sample(model, actor, clip, camera, 0.12, 1, false)
  assert.ok(mesh.visible)
  assert.equal(position.getY(1), 1)
  assert.equal(mesh.geometry.drawRange.count * 2, flight)
  trace.sample(model, actor, clip, camera, 0.22, 1, false)
  trace.sample(model, actor, clip, camera, 0.31, 1, false)
  const color = mesh.geometry.getAttribute('color')
  assert.ok(color.getW(4) > 0)
  assert.equal(color.getW(7), 0)
  trace.sample(model, actor, clip, camera, 0.35, 1, true)
  assert.ok(!mesh.visible)
})
