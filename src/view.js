import * as T from 'three'
import { beacons, waypoint } from './beacons.js'
import { city, halo } from './city.js'
import { rig } from './rig.js'
import { floor, clamp, chooseAnchor } from './island.js'
import { heroes } from './fighters.js'
import { canRecruit, dist, friendly } from './sim.js'
const { sin, cos, PI, exp, hypot } = Math
const V = T.Vector3
export function view(canvas, overlay) {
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
  const portraits = new T.Scene(),
    lens = new T.PerspectiveCamera(29, 1, 0.02, 30)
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
  for (let i = 0; i < 1600; i++)
    dust.push(
      Math.random() * 120 - 60,
      Math.random() * 65 - 32,
      Math.random() * 120 - 60,
    )
  dustGeo.setAttribute('position', new T.Float32BufferAttribute(dust, 3))
  const sparks = new T.Points(
    dustGeo,
    new T.PointsMaterial({
      color: 0xffc775,
      size: 0.34,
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
    ring.visible = false
    missions.hide()
    for (const m of models) m.group.visible = false
    camera.fov = 56
    camera.updateProjectionMatrix()
    camera.position.set(
      19 + sin(t * 0.08) * 12,
      128 + sin(t * 0.3) * 2,
      291 + cos(t * 0.09) * 16,
    )
    camera.lookAt(camera.position.x - 2 + mx * 4, 103, -45)
    updateCity(t, camera)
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
  const shadowGeo = new T.PlaneGeometry(3.5, 3.5).rotateX(-PI / 2),
    shadowMat = new T.MeshBasicMaterial({
      color: 0x090519,
      map: glow,
      transparent: true,
      depthWrite: false,
    })
  const fx = []
  function burst(a, k, boom = false) {
    const col = heroes[k].glow
    fx.push({ x: a.x, y: a.y + 1, z: a.z, age: 0, col, boom })
    shake = boom ? 0.39 : 0.18
  }
  const ropeMat = new T.LineBasicMaterial({ color: 0xc5ffff })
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
  const tmp = new V(),
    look = new V(),
    ideal = new V()
  let pullback = 0
  function project(x, y, z) {
    tmp.set(x, y, z).project(camera)
    if (tmp.z > 1 || tmp.z < 0) return null
    return [((tmp.x + 1) * w) / 2, ((1 - tmp.y) * h) / 2]
  }
  function label(a, me, m) {
    let [x, y] = project(m.p.x, m.p.y + 2.67, m.p.z) || []
    if (!x || x < 15 || x > w - 15 || y < 35 || y > h) return
    const r = dist(a, me),
      ally = friendly(me, a),
      neutral = a.hench && a.owner === -1
    ctx.fillStyle = ally ? '#3fffd0' : neutral ? '#ffd253' : '#ff655c'
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - 5, y - 7)
    ctx.lineTo(x + 5, y - 7)
    ctx.fill()
    if (r > 65) return
    ctx.font = 'bold 13px Barlow, sans-serif'
    ctx.textAlign = 'center'
    ctx.shadowColor = '#08081a'
    ctx.shadowBlur = 4
    ctx.fillText(
      canRecruit(me, a) ? 'RECRUIT' : !a.hp ? 'DOWN' : a.name,
      x,
      y - 19,
    )
    ctx.shadowBlur = 0
    ctx.fillStyle = '#120e24'
    ctx.fillRect(x - 21, y - 15, 42, 4)
    ctx.fillStyle = ally ? '#3fffd0' : neutral ? '#ffd253' : '#ff655c'
    ctx.fillRect(
      x - 21,
      y - 15,
      (42 * a.hp) / (a.hench ? 42 : heroes[a.k].hp),
      4,
    )
  }
  function game(g, id, yaw, pitch, t, dt) {
    if (g !== session) init(g, id)
    const me = g.actors[id],
      focus = me.hp ? me : g.actors.find((a) => !a.hench && a.hp) || me
    const speed = hypot(focus.vx, focus.vz, focus.vy),
      s = sin(yaw),
      c = cos(yaw)
    const f = clamp(speed / 54, 0, 1)
    const m0 = models[focus.id]
    if (m0 !== session.watched) {
      camReady = false
      session.watched = m0
    }
    for (const a of g.actors) {
      const m = models[a.id],
        near = a.id === focus.id || dist(focus, a) < 145
      m.group.visible = (a.hp > 0 || a.downBy === focus.id) && near
      if (!m.group.visible) continue
      m.p.lerp(
        tmp.set(a.x, a.y, a.z),
        camReady ? 1 - exp(-dt * (a === focus ? 27 : 15)) : 1,
      )
      const p = m.p
      m.root.position.copy(p)
      const facing = a === focus && !a.action ? yaw : a.yaw,
        ry = PI - facing
      m.y +=
        Math.atan2(sin(ry - m.y), cos(ry - m.y)) *
        (camReady ? 1 - exp(-dt * 17) : 1)
      m.root.rotation.y = m.y
      m.root.scale.setScalar(a.hench ? 0.92 : a === focus ? 1.13 : 1.09)
      m.pose(a, t)
      m.shadow.position.set(p.x, floor(p.x, p.z) + 0.19, p.z)
      m.shadow.visible = p.y - m.shadow.position.y < 8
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
    pullback += (f - pullback) * (camReady ? 1 - exp(-dt * 6) : 1)
    const camDist = 5.15 + pullback * 2.6
    const down = pitch + 0.19 + (focus.vy < -24 ? 0.16 : 0)
    look.set(p.x, p.y + 1.52, p.z)
    ideal.set(-s * cos(down), sin(down), c * cos(down)).multiplyScalar(camDist)
    let reach = 1
    for (let i = 0.06; i <= 1; i += 0.045) {
      if (
        floor(p.x + ideal.x * i, p.z + ideal.z * i, 0.26) >
        look.y + ideal.y * i - 0.22
      ) {
        reach = Math.max(0.065, i - 0.05)
        break
      }
    }
    ideal.multiplyScalar(reach).add(look)
    ideal.y = Math.max(ideal.y, 0.72 + floor(ideal.x, ideal.z))
    camera.position.copy(ideal)
    if (reach < 0.18) m0.root.visible = false
    else m0.root.visible = true
    if (shake > 0) {
      camera.position.x += sin(t * 159) * shake
      camera.position.y += cos(t * 153) * shake
      shake = Math.max(0, shake - dt * 1.55)
    }
    if ((focus.trip || focus.onFerry) && p.z > 1670) {
      camera.position.set(p.x - 29, p.y + 6, p.z + 20)
      look.set((p.x - 269) / 2, (p.y + 39) / 2, (p.z + 1846) / 2)
    }
    camera.lookAt(look)
    camera.rotateZ(clamp((focus.vx * c + focus.vz * s) * 0.0025, -0.095, 0.095))
    camera.fov = 62 + pullback * 15
    camera.updateProjectionMatrix()
    camReady = true
    ring.visible = g.mode !== 'roam'
    ring.position.set(g.ring.x, 140, g.ring.z)
    ring.scale.set(g.ring.r, 1, g.ring.r)
    const goal = missions.show(g, focus, t, camera)
    sparks.position.copy(camera.position)
    updateCity(t, camera)
    gpu.clear()
    gpu.render(scene, camera)
    ctx.clearRect(0, 0, w, h)
    for (const a of g.actors)
      if (a !== focus && models[a.id].group.visible)
        label(a, focus, models[a.id])
    waypoint(ctx, goal, focus, project, yaw, w, h)
    const anchor = focus.rope || chooseAnchor(focus, yaw)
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
      const pt = project(p.x, p.y + 1, p.z)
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
    if (f > 0.5)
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
