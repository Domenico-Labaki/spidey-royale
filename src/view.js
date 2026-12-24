import * as T from 'three'
import { beacons, waypoint } from './beacons.js'
import { city, halo } from './city.js'
import { rig, fighterScale, henchmanScale } from './rig.js'
import { floor, clamp, chooseAnchor } from './island.js'
import { heroes } from './fighters.js'
import { predictLanding } from './landing.js'
import { nameplate } from './markers.js'
import { dist, waterline } from './sim.js'
const { sin, cos, PI, exp, hypot } = Math
const V = T.Vector3
export function view(canvas, overlay) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const gpu = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  gpu.autoClear = false
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(66, 1, 0.08, 3500),
    updateCity = city(scene)
  const missions = beacons(scene)
  const frustum = new T.Frustum(),
    projection = new T.Matrix4()
  function updateFrustum() {
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    )
  }
  const portraits = new T.Scene(),
    lens = new T.PerspectiveCamera(29, 1, 0.02, 30)
  scene.matrixAutoUpdate = portraits.matrixAutoUpdate = false
  portraits.add(new T.HemisphereLight(0xffede3, 0x7979af, 1.62))
  for (const [c, n, x, y, z] of [
    [0xffdcad, 2.1, 3, 4, 2],
    [0x83d7ff, 3.8, -4, 2, -1],
    [0xff551a, 6, 2, 2, -3],
  ]) {
    const lamp = new T.DirectionalLight(c, n)
    lamp.position.set(x, y, z)
    portraits.add(lamp)
  }
  const cast = heroes.map((_, k) => {
    const q = rig(k, false, true)
    portraits.add(q.root)
    return q
  })
  const ctx = overlay.getContext('2d')
  let w,
    h,
    hero = -1,
    age = 0,
    shake = 0,
    camReady = false,
    session,
    models = []
  const color = new T.Color(),
    glow = halo()
  const dustGeo = new T.BufferGeometry(),
    dust = []
  for (let i = 0; i < 320; i++)
    dust.push(
      Math.random() * 120 - 60,
      Math.random() * 65 - 32,
      Math.random() * 120 - 60,
    )
  dustGeo.setAttribute('position', new T.Float32BufferAttribute(dust, 3))
  const sparks = new T.Points(
    dustGeo,
    new T.PointsMaterial({
      color: 0xfff6d9,
      size: 0.16,
      opacity: 0.44,
      map: glow,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  scene.add(sparks)
  const ring = new T.Mesh(
    new T.CylinderGeometry(1, 1, 340, 96, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 u;void main(){float l=step(.94,fract(u.y*45.));gl_FragColor=vec4(.97,.05,.29,.13+.13*l);}',
    }),
  )
  scene.add(ring)
  // A depth-tested decal stays on the actual roof, even when the camera
  // rotates behind a different building.
  const ink = document.createElement('canvas')
  ink.width = ink.height = 256
  const mark = ink.getContext('2d')
  mark.translate(128, 128)
  mark.fillStyle = 'rgba(35,251,228,0.16)'
  mark.beginPath()
  mark.arc(0, 0, 99, 0, 2 * PI)
  mark.fill()
  for (const [color, line] of [
    ['#071730', 16],
    ['#81fff4', 8],
  ]) {
    mark.strokeStyle = color
    mark.lineWidth = line
    mark.beginPath()
    for (let i = 0; i < 4; i++) {
      mark.moveTo(73, 0)
      mark.lineTo(119, 0)
      mark.moveTo(99 * Math.cos(0.12), 99 * Math.sin(0.12))
      mark.arc(0, 0, 99, 0.12, PI / 2 - 0.12)
      mark.rotate(PI / 2)
    }
    mark.moveTo(12, 0)
    mark.arc(0, 0, 12, 0, PI * 2)
    mark.stroke()
  }
  const map = new T.CanvasTexture(ink)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = Math.min(4, gpu.capabilities.getMaxAnisotropy())
  const landing = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  )
  landing.rotation.x = -PI / 2
  scene.add(landing)
  let nextPrediction = 0

  function resize() {
    w = innerWidth
    h = innerHeight
    camera.aspect = lens.aspect = w / h
    camera.updateProjectionMatrix()
    lens.updateProjectionMatrix()
    gpu.setPixelRatio(
      Math.min(window.devicePixelRatio, 1.65, Math.sqrt(2400000 / (w * h))),
    )
    gpu.setSize(w, h, false)
    overlay.width = w
    overlay.height = h
  }
  resize()
  window.addEventListener('resize', resize)
  function menu(k, t, dt, mx) {
    if (hero !== k) {
      age = 0
      hero = k
    }
    age += dt
    camReady = false
    ring.visible = landing.visible = false
    missions.hide()
    for (const m of models) m.group.visible = m.root.visible = false
    camera.fov = 56
    camera.updateProjectionMatrix()
    camera.position.set(
      19 + sin(t * 0.08) * 12,
      128 + sin(t * 0.3) * 2,
      291 + cos(t * 0.09) * 16,
    )
    camera.lookAt(camera.position.x - 2 + mx * 4, 103, -45)
    updateFrustum()
    updateCity(t, camera, null, frustum)
    sparks.position.copy(camera.position)
    sparks.rotation.y = t * 0.035
    gpu.clear()
    gpu.render(scene, camera)
    gpu.clearDepth()
    const small = w / h < 1
    lens.position.set(
      0,
      small ? 0.94 : [1.232, 1.244, 1.19, 1.079][k],
      small ? 5.9 : [3.76, 3.98, 4.7, 4.97][k],
    )
    lens.rotation.set(0, 0, 0)
    cast.forEach(({ root, pose }, i) => {
      root.visible = k === i
      if (root.visible) {
        root.position.set(
          ((small ? 0.173 : 0.195) * lens.position.z * 0.517 * w) / h,
          small ? 0.25 : k === 3 ? 0.032 : -0.043,
          0,
        )
        root.rotation.y =
          -0.52 + 0.08 * sin(t * 0.79) + mx * 0.25 + exp(-age * 12) * 0.45
        pose({ vx: 0, vz: 0 }, t, true)
      }
    })
    gpu.render(portraits, lens)
  }
  const shadowGeo = new T.PlaneGeometry(1.52, 1.39).rotateX(-PI / 2),
    shadowMat = new T.MeshBasicMaterial({
      color: 0x090519,
      map: glow,
      transparent: true,
      depthWrite: false,
    })
  const fx = []
  function burst(a, k, boom = false) {
    const col = heroes[k].glow
    fx.push({ x: a.x, y: a.y + fighterScale, z: a.z, age: 0, col, boom })
    shake = reduced.matches ? 0 : boom ? 0.23 : 0.095
  }
  const ropeMat = new T.LineBasicMaterial({ color: 0xefffff })
  function init(g, id) {
    for (const m of models) {
      scene.remove(m.group)
      m.line.geometry.dispose()
      m.dispose()
    }
    session = g
    camReady = false
    models = g.actors.map((a) => {
      const model = rig(a.k, a.hench, a.id === id),
        group = new T.Group(),
        shadow = new T.Mesh(shadowGeo, shadowMat)
      const line = new T.Line(
        new T.BufferGeometry().setFromPoints([new V(), new V()]),
        ropeMat,
      )
      group.add(model.root, shadow, line)
      scene.add(group)
      line.frustumCulled = false
      const p = new V(a.x, a.y, a.z)
      return {
        ...model,
        group,
        shadow,
        line,
        p,
        prev: p.clone(),
        y: 0,
        flare: 0,
      }
    })
  }
  const plates = []
  const fighterBounds = new T.Sphere(new V(), 2.1)
  const tmp = new V(),
    look = new V(),
    ideal = new V()
  let pullback = 0,
    rise = 0,
    extension = 1
  function project(x, y, z) {
    tmp.set(x, y, z).project(camera)
    if (tmp.z > 1 || tmp.z < 0) return null
    return [((tmp.x + 1) * w) / 2, ((1 - tmp.y) * h) / 2]
  }
  function game(g, id, yaw, pitch, t, dt, target = null) {
    if (g !== session) init(g, id)
    const me = g.actors[id],
      focus = me.hp ? me : g.actors.find((a) => !a.hench && a.hp) || me
    const speed = hypot(focus.vx, focus.vz, focus.vy * 0.55),
      s = sin(yaw),
      c = cos(yaw)
    const f = clamp(speed / 37, 0, 1)
    const m0 = models[focus.id]
    if (m0 !== session.watched || m0.p.distanceTo(focus) > 60) {
      camReady = false
      session.watched = m0
    }
    for (const a of g.actors) {
      const m = models[a.id],
        near = a.id === focus.id || dist(focus, a) < 145
      m.group.visible = (a.hp > 0 || a.downBy === focus.id) && near
      if (!m.group.visible) {
        m.root.visible = false
        continue
      }
      m.p.lerp(
        tmp.set(a.x, a.y, a.z),
        camReady ? 1 - exp(-dt * (a === focus ? 27 : 15)) : 1,
      )
      const p = m.p
      m.root.position.copy(p)
      const ry = PI - a.yaw
      m.y +=
        Math.atan2(sin(ry - m.y), cos(ry - m.y)) *
        (camReady ? 1 - exp(-dt * 17) : 1)
      m.root.rotation.y = m.y
      m.root.scale.setScalar(a.hench ? henchmanScale : fighterScale)
      if (a.ground && a.y === 0) m.root.position.y += 0.022
      m.pose(a, t)
      const deck = floor(p.x, p.z)
      m.shadow.position.set(p.x, deck ? deck + 0.012 : 0.048, p.z)
      m.shadow.visible =
        !a.swimming && p.y >= 0 && p.y - m.shadow.position.y < 8
      m.line.visible = !!a.rope
      if (a.rope) {
        m.hand.getWorldPosition(tmp)
        const attr = m.line.geometry.attributes.position
        attr.setXYZ(0, tmp.x, tmp.y, tmp.z)
        attr.setXYZ(1, a.rope.x, a.rope.y, a.rope.z)
        attr.needsUpdate = true
      }
    }
    const p = m0.p
    const ease = camReady ? 1 - exp(-dt * 7.4) : 1
    const motion = reduced.matches ? 0 : 1
    // Dolly back a little to show the approach. No aim changes from
    // movement, momentum, rope direction or target acquisition.
    rise +=
      ((focus.swimming ? 0.31 : focus.climbing ? 0.84 : 0.71) - rise) * ease
    pullback += (f - pullback) * (camReady ? 1 - exp(-dt * 5) : 1)
    const camDist = 3.15 + pullback * (0.88 + motion * 0.72)
    const down = pitch + 0.19
    look.set(p.x, p.y + rise, p.z)
    ideal.set(-s * cos(down), sin(down), c * cos(down)).multiplyScalar(camDist)
    let reach = 1
    for (let i = 0.06; i <= 1; i += 0.045) {
      // While swimming the target sits below street level. Ignore an empty
      // lot in this raycast or the camera collapses into the swimmer's head.
      const roof = floor(look.x + ideal.x * i, look.z + ideal.z * i, 0.13)
      const height = roof || (focus.swimming ? waterline : 0)
      if (height > look.y + ideal.y * i - 0.11) {
        reach = Math.max(0.065, i - 0.05)
        break
      }
    }
    extension = Math.min(reach, extension + (reach - extension) * ease)
    ideal.multiplyScalar(extension).add(look)
    const surface = floor(ideal.x, ideal.z) || (focus.swimming ? waterline : 0)
    ideal.y = Math.max(ideal.y, 0.34 + surface)
    camera.position.copy(ideal)
    m0.root.visible = extension >= 0.18
    if (shake > 0) {
      camera.position.x += sin(t * 159) * shake * 0.45
      camera.position.y += cos(t * 153) * shake * 0.45
      shake = Math.max(0, shake - dt * 1.55)
    }
    if ((focus.trip || focus.onFerry) && p.z > 1670) {
      camera.position.set(p.x - 29, p.y + 6, p.z + 20)
      look.set((p.x - 269) / 2, (p.y + 39) / 2, (p.z + 1846) / 2)
    }
    camera.lookAt(look)
    camera.fov = reduced.matches ? 65 : 63 + pullback * 5
    camera.updateProjectionMatrix()
    camReady = true
    if (focus.ground || focus.climbing || focus.swimming || focus.wall) {
      landing.visible = false
      nextPrediction = 0
    } else if (t >= nextPrediction) {
      nextPrediction = t + 1 / 15
      const point = predictLanding(focus, yaw)
      landing.visible = !!point
      if (point) {
        landing.position.set(point.x, point.y + 0.085, point.z)
        landing.scale.setScalar(
          clamp(p.distanceTo(landing.position) * 0.06, 0.88, 2.35),
        )
      }
    }
    ring.visible = g.mode !== 'roam'
    ring.position.set(g.ring.x, 140, g.ring.z)
    ring.scale.set(g.ring.r, 1, g.ring.r)
    const goal = missions.show(g, focus, t, camera)
    sparks.position.copy(camera.position)
    updateFrustum()
    // The animated skin has no reliable static bounds. Cull its rig with a
    // conservative sphere, leaving world-space lines, shadows and labels independent.
    for (const m of models) {
      if (m === m0 || !m.group.visible) continue
      fighterBounds.center.copy(m.p)
      fighterBounds.center.y += fighterScale
      m.root.visible = frustum.intersectsSphere(fighterBounds)
    }
    updateCity(t, camera, focus, frustum)
    gpu.clear()
    gpu.render(scene, camera)
    ctx.clearRect(0, 0, w, h)
    // Reserve space for the active route, then human players before bots and crew.
    plates.length = 0
    const route = waypoint(ctx, goal, focus, project, yaw, w, h)
    if (route) plates.push(route)
    for (const a of g.actors) {
      if (a !== focus && models[a.id].group.visible)
        nameplate(
          ctx,
          project,
          a,
          focus,
          models[a.id],
          a === target,
          w,
          h,
          plates,
        )
    }
    const steer = Number(!!(focus.held & 8)) - Number(!!(focus.held & 4))
    const anchor =
      focus.k !== 3 &&
      !focus.climbing &&
      (focus.rope ||
        ((!(focus.held & 16) || focus.castDelay > 0) &&
          chooseAnchor(focus, yaw, steer)))
    if (anchor) {
      const [x, y] = project(anchor.x, anchor.y, anchor.z) || []
      if (x) {
        ctx.strokeStyle = '#9efffa'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(x, y, 7, 0, PI * 2)
        ctx.stroke()
        ctx.fillStyle = '#d5ffff'
        ctx.fillRect(x - 1, y - 1, 3, 3)
      }
    }
    if (focus.flame) {
      const pt = project(p.x, p.y + fighterScale, p.z)
      if (pt)
        for (let j = 0; j < 38; j++) {
          const a = t * 4 + j,
            r = 16 + ((j * 21 + t * 42) % 45)
          ctx.fillStyle = '#ffcd42'
          ctx.globalAlpha = 1 - (r - 16) / 48
          ctx.fillRect(pt[0] + sin(a) * r, pt[1] + cos(a) * r * 1.4, 3, 4)
        }
      ctx.globalAlpha = 1
    }
    if (motion && f > 0.5)
      for (let i = 0; i < 42; i++) {
        const a = i * 2.4,
          r = 0.33 + ((((i * 0.36 - t * 2) % 1) + 1) % 1) * 0.24
        ctx.strokeStyle = 'rgba(200,245,255,' + (f - 0.5) * 0.52 + ')'
        ctx.lineWidth = (i % 3) + 1
        ctx.beginPath()
        ctx.moveTo(w * (0.5 + r * sin(a)), h * (0.5 + r * cos(a)))
        ctx.lineTo(
          w * (0.5 + (r + 0.12) * sin(a)),
          h * (0.5 + (r + 0.12) * cos(a)),
        )
        ctx.stroke()
      }
    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i]
      e.age += dt
      const u = e.age / (e.boom ? 0.58 : 0.31)
      if (u > 1) {
        fx.splice(i, 1)
        continue
      }
      const [x, y] = project(e.x, e.y, e.z) || []
      if (!x) continue
      ctx.save()
      ctx.translate(x, y)
      ctx.globalAlpha = 1 - u
      ctx.strokeStyle = e.col
      ctx.shadowColor = e.col
      ctx.shadowBlur = 12
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.ellipse(0, 0, (e.boom ? 185 : 75) * u, 55 * u, -0.23, 0, 2 * PI)
      ctx.stroke()
      for (let j = 0; j < 13; j++) {
        ctx.rotate(2.4)
        ctx.fillStyle = j % 2 ? e.col : '#fff'
        ctx.beginPath()
        ctx.moveTo(21 * u, 3)
        ctx.lineTo((50 + (j % 5) * 20) * u, 0)
        ctx.lineTo(20 * u, -4)
        ctx.fill()
      }
      ctx.restore()
    }
  }
  return { menu, game, burst }
}
