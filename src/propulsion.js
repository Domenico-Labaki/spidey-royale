import * as T from 'three'
import { bombDuration } from './motion.js'

// One instance per glider, reused between launches. Both the throw and the
// blast stay in world space as the board leaves the point of ignition.
export function propulsion(group, hand, glow) {
  const root = new T.Group()
  group.add(root)
  root.visible = false
  const shell = hand.getObjectByName('BoostCanister')?.clone()
  if (shell) {
    shell.scale.multiplyScalar(1.8)
    root.add(shell)
  }
  const core = new T.Sprite(
    new T.SpriteMaterial({
      map: glow,
      color: 0xffbf61,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  root.add(core)
  const wave = new T.Mesh(
    new T.RingGeometry(0.92, 1, 48),
    new T.MeshBasicMaterial({
      color: 0xffdb83,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
    }),
  )
  wave.rotation.x = -Math.PI / 2
  root.add(wave)
  const count = 30,
    sparks = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(count * 6), 3)
  const colors = new T.BufferAttribute(new Float32Array(count * 6), 3)
  sparks.setAttribute('position', positions)
  sparks.setAttribute('color', colors)
  for (let i = 0; i < count; i++) {
    colors.setXYZ(i * 2, 1, 0.83, 0.32)
    colors.setXYZ(i * 2 + 1, 1, 0.14, 0.007)
  }
  const jets = new T.LineSegments(
    sparks,
    new T.LineBasicMaterial({
      transparent: true,
      vertexColors: true,
      depthWrite: false,
    }),
  )
  jets.frustumCulled = false
  root.add(jets)
  const from = new T.Vector3()
  let ticks = 0,
    stamp = 0
  return {
    draw(a, p, time, motion) {
      if (!a.bombTicks) {
        root.visible = false
        ticks = 0
        return
      }
      if (!ticks || a.bombTicks > ticks + 5) {
        root.position.set(p.x, p.y - 0.32, p.z)
        hand.getWorldPosition(from).sub(root.position)
      }
      root.visible = true
      if (a.bombTicks !== ticks) stamp = time
      ticks = a.bombTicks
      const elapsed =
        bombDuration - ticks + Math.min(0.95, Math.max(0, (time - stamp) * 30))
      const drop = Math.min(1, elapsed / 3.5)
      if (shell) {
        shell.visible = drop < 1
        shell.position.copy(from).multiplyScalar(1 - drop * drop)
        shell.rotation.set(elapsed, 0.7 * elapsed, 0.2)
      }
      const u = Math.max(0, (elapsed - 3.5) / (bombDuration - 3.5))
      const fade = (1 - u) ** 2
      core.position.y = 0.07 + 0.38 * u
      core.material.opacity = (u ? 1 : 0.32) * (motion ? 1 : 0.45) * fade
      core.scale.setScalar(u ? 4 + 3.5 * u : 0.6)
      wave.visible = jets.visible = motion && u > 0
      if (!wave.visible) return
      wave.scale.setScalar(0.4 + 3.2 * Math.sqrt(u))
      wave.material.opacity = 0.82 * fade
      jets.material.opacity = 1 - u
      for (let i = 0; i < count; i++) {
        const angle = i * 2.39996
        const r = (0.55 + (i % 7) * 0.13) * (0.3 + 3 * u)
        const x = r * Math.cos(angle),
          z = r * Math.sin(angle)
        const y = u * (1 + (i % 6)) - 3.2 * u * u
        positions.setXYZ(2 * i, x, y, z)
        positions.setXYZ(2 * i + 1, x * 0.75, y * 0.75 - 0.16, z * 0.75)
      }
      positions.needsUpdate = true
    },
    hide() {
      root.visible = false
      ticks = 0
    },
    dispose() {
      for (const m of [jets, wave]) m.geometry.dispose()
      for (const m of [jets, wave, core]) m.material.dispose()
    },
  }
}
