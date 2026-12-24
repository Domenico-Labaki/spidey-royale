import * as T from 'three'
import { beacons, waypoint } from './beacons.js'
import { city, halo } from './city.js'
import { rig, fighterScale, henchmanScale } from './rig.js'
import { floor, clamp, chooseAnchor } from './island.js'
import { heroes, buttons, actionDuration, contactTime } from './fighters.js'
import { followCamera } from './follow-camera.js'
import { smooth } from './choreography.js'
import { sampleCast } from './traversal.js'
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
  }
  function shield(a) {
    fx.push({
      x: a.x,
      y: a.y + fighterScale,
      z: a.z,
      age: 0,
      col: '#68ddff',
      shield: true,
    })
  }
  const boom = followCamera(camera, floor, waterline)
  const ropeMat = [0xeaffff, 0x8dcfff, 0x8772ec, 0xb5ff99].map(
    (color) => new T.LineBasicMaterial({ color }),
  )
  const pulseMat = heroes.map(
    (q) =>
      new T.LineBasicMaterial({
        color: q.glow,
        transparent: true,
        opacity: 0.88,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
  )
  const cable = (material, points = 2) => {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute(
      'position',
      new T.BufferAttribute(new Float32Array(points * 3), 3).setUsage(
        T.DynamicDrawUsage,
      ),
    )
    const line = new T.Line(geometry, material)
    line.frustumCulled = false
    line.visible = false
    return line
  }
  function drawCable(line, socket, cast) {
    const { anchor: end, fraction, reel, draw } = cast
    line.visible = !!end && fraction > 0
    if (!line.visible) return
    const attr = line.geometry.attributes.position
    socket.getWorldPosition(tmp)
    // A small wave travels down the extending strand. Under tension the
    // line straightens completely. The last vertex never passes the tip.
    const ripple = (reel ? 0.105 : draw ? 0.054 : 0) * sin(PI * fraction)
    for (let i = 0; i < attr.count; i++) {
      const u = i / (attr.count - 1),
        along = fraction * u
      const sway = sin(PI * u) * ripple
      attr.setXYZ(
        i,
        tmp.x +
          (end.x - tmp.x) * along +
          sway * cos(PI * (u * 4 - fraction * 3)),
        tmp.y + (end.y - tmp.y) * along - sway,
        tmp.z +
          (end.z - tmp.z) * along +
          sway * sin(PI * (u * 4 - fraction * 3)),
      )
    }
    attr.needsUpdate = true
  }
  const destination = new V()
  function strikeTrace(m, a, clip, enemy) {
    const pulse = m.pulse
    pulse.visible = false
    if (!clip || !a.confirmed || !enemy || clip.elapsed < clip.contact - 1e-5)
      return
    const decay = (clip.elapsed - clip.contact) / (clip.a === 6 ? 0.17 : 0.102)
    if (decay > 1) return
    const tip = m.socket(clip.side, clip.kick)
    tip.getWorldPosition(tmp)
    destination.copy(enemy)
    destination.y += clamp(0.5 * clip.height, 0.28, 0.87)
    if (tmp.distanceToSquared(destination) < 0.035) return
    // The short taper bridges fast moving targets at the server-confirmed
    // contact, and naturally contracts back to the launching wrist.
    const attr = pulse.geometry.attributes.position
    const end = clamp(1 - (decay - 0.4) * 1.67, 0, 1)
    for (let i = 0; i < attr.count; i++) {
      const u = i / (attr.count - 1)
      const f = end * u
      const curve =
        sin(PI * u) *
        (0.044 + 0.019 * sin(timeCode(a) * 11 + u * 27)) *
        (i % 2 === 0 ? 1 : -1)
      attr.setXYZ(
        i,
        tmp.x + (destination.x - tmp.x) * f + curve,
        tmp.y + (destination.y - tmp.y) * f + curve * 0.57,
        tmp.z + (destination.z - tmp.z) * f + curve,
      )
    }
    attr.needsUpdate = true
    pulse.visible = true
  }
  function timeCode(a) {
    return (a.serial || 0) + (a.anim || 0)
  }

  function init(g, id) {
    for (const m of models) {
      scene.remove(m.group)
      for (const line of [m.line, m.pulse]) line.geometry.dispose()
      m.dispose()
    }
    session = g
    camReady = false
    models = g.actors.map((a) => {
      const model = rig(a.k, a.hench, a.id === id),
        group = new T.Group(),
        shadow = new T.Mesh(shadowGeo, shadowMat)
      const line = cable(ropeMat[a.k], 10),
        pulse = cable(pulseMat[a.k], 13)
      group.add(model.root, shadow, line, pulse)
      scene.add(group)
      model.root.scale.setScalar(a.hench ? henchmanScale : fighterScale)
      const p = new V(a.x, a.y, a.z)
      return {
        ...model,
        group,
        shadow,
        line,
        cast: {},
        pulse,
        p,
        y: PI - a.yaw,
      }
    })
  }
  const plates = []
  const fighterBounds = new T.Sphere(new V(), 2.1)
  const tmp = new V()
  let cue = null,
    nextCue = 0
  function project(x, y, z) {
    tmp.set(x, y, z).project(camera)
    if (tmp.z > 1 || tmp.z < 0) return null
    return [((tmp.x + 1) * w) / 2, ((1 - tmp.y) * h) / 2]
  }
  function game(g, id, yaw, pitch, t, dt, target = null) {
    if (g !== session) init(g, id)
    const me = g.actors[id],
      focus = me.hp ? me : g.actors.find((a) => !a.hench && a.hp) || me
    const speed = hypot(focus.vx, focus.vz, focus.vy * 0.55)
    const motion = !reduced.matches
    const f = clamp(speed / 23, 0, 1)
    const m0 = models[focus.id]
    if (session.watched !== m0 || m0.p.distanceToSquared(focus) > 100) {
      session.watched = m0
      camReady = false
      nextCue = nextPrediction = 0
    }

    // First establish displayed transforms for both partners. A grab
    // must never read last frame's hand position due to join order.
    for (const a of g.actors) {
      const m = models[a.id]
      const visible =
        (a.hp > 0 || a.downBy === focus.id) &&
        (a === focus || dist(focus, a) < 145)
      if (!visible) {
        m.group.visible = m.root.visible = false
        continue
      }
      const snap =
        !camReady || !m.group.visible || m.p.distanceToSquared(a) > 64
      m.group.visible = true
      // Keep a two-hand pivot until the hips pass the roof. This short
      // visual transition never delays an attack or changes a landing.
      if (m.edge && a.ground && !snap) {
        m.vault = { edge: m.edge, start: t, from: m.p.clone(), phase: 0 }
      }
      m.edge = a.ledge
      if (m.vault) {
        const f = (m.vault.phase = clamp((t - m.vault.start) / 0.22, 0, 1))
        if (
          f >= 1 ||
          snap ||
          !a.ground ||
          a.action ||
          a.stun ||
          a.grippedBy >= 0 ||
          hypot(a.vx, a.vz) > 3
        )
          m.vault = null
      }
      const paired = a.grip >= 0 || a.grippedBy >= 0 || a.ledge
      const rate = paired ? 72 : a === focus ? 35 : 21
      m.p.lerp(tmp.set(a.x, a.y, a.z), snap ? 1 : -Math.expm1(-dt * rate))
      if (m.vault) {
        const { from, phase } = m.vault
        m.p.copy(from).lerp(tmp, smooth((phase - 0.22) / 0.78))
        m.p.y =
          from.y +
          (a.y - from.y) * smooth(phase / 0.73) +
          0.045 * sin(phase * PI)
      }
      m.root.position.copy(m.p)
      if (a.ground && a.y === 0) m.root.position.y += 0.022
      const holder = g.actors[a.grippedBy]
      const heading = holder
        ? Math.atan2(holder.x - a.x, a.z - holder.z)
        : a.yaw
      const delta = PI - heading - m.y
      m.y +=
        Math.atan2(sin(delta), cos(delta)) *
        (snap || paired || a.climbing
          ? 1
          : -Math.expm1(-dt * (a.action ? 43 : 18)))
      m.root.rotation.y = m.y
    }
    const p = m0.p
    const showBody = boom(focus, p, yaw, pitch, dt, reduced.matches, !camReady)
    camReady = true
    updateFrustum()

    for (const a of g.actors) {
      const m = models[a.id]
      if (!m.group.visible) continue
      fighterBounds.center.copy(m.p)
      fighterBounds.center.y += fighterScale
      m.root.visible =
        m === m0 ? showBody : frustum.intersectsSphere(fighterBounds)
      m.line.visible = m.pulse.visible = m.shadow.visible = false
      const cast = sampleCast(a, m.cast, t)
      if (!m.root.visible && !cast.anchor && !(a.action && a.confirmed))
        continue
      const other = models[a.grip >= 0 ? a.grip : a.focus]
      const endpoint = other?.group.visible ? other.p : null
      const clip = m.pose(a, t, false, endpoint, m.vault, cast)
      if (m.root.visible && !a.swimming && m.p.y >= 0) {
        const deck = floor(m.p.x, m.p.z)
        m.shadow.position.set(m.p.x, deck ? deck + 0.012 : 0.048, m.p.z)
        m.shadow.visible = m.p.y >= deck - 0.02 && m.p.y - deck < 7
      }
      drawCable(m.line, m.hand, cast)
      strikeTrace(m, a, clip, endpoint)
    }
    if (
      focus.ground ||
      focus.climbing ||
      focus.swimming ||
      focus.wall ||
      focus.ledge
    ) {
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
    updateCity(t, camera, focus, frustum)
    gpu.clear()
    gpu.render(scene, camera)
    ctx.clearRect(0, 0, w, h)
    if (focus.swimming && camera.position.y < waterline) {
      const depth = clamp((waterline - camera.position.y) / 2.6, 0, 1)
      const haze = ctx.createLinearGradient(0, 0, 0, h)
      haze.addColorStop(0, 'rgba(34,190,196,.24)')
      haze.addColorStop(1, 'rgba(3,27,54,' + (0.41 + 0.36 * depth) + ')')
      ctx.fillStyle = haze
      ctx.fillRect(0, 0, w, h)
    }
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
    // A small directional cue follows the attacker's wind-up. The cue
    // ends at impact and never dodges, turns, or slows time for the player.
    let danger = Infinity,
      threat
    for (const rival of g.actors) {
      if (
        !rival.hp ||
        !rival.action ||
        rival.confirmed ||
        rival.focus !== focus.id
      )
        continue
      const remaining =
        rival.anim -
        actionDuration(rival.action, rival.combo, rival.k) +
        contactTime(rival.action, rival.combo, rival.k)
      if (remaining > 0 && remaining < danger) {
        danger = remaining
        threat = rival
      }
    }
    if (threat && danger <= 0.32) {
      const heading =
        Math.atan2(threat.x - focus.x, focus.z - threat.z) - yaw - PI / 2
      ctx.save()
      ctx.translate(w * 0.5, h * 0.5)
      ctx.rotate(heading)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(0, 0, Math.max(34, h * 0.077), -0.38, 0.38)
      ctx.strokeStyle = '#15172e'
      ctx.lineWidth = 7
      ctx.stroke()
      ctx.strokeStyle = danger > 5 / 30 ? '#ffb230' : '#ff435c'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.restore()
    }
    const canCast =
      focus.k !== 3 &&
      !focus.climbing &&
      !focus.ledge &&
      !focus.swimming &&
      focus.hp &&
      !focus.stun
    if (!canCast || focus.rope || m0.cast.step) {
      cue = null
      nextCue = 0
    } else if (t >= nextCue) {
      const steer =
        Number(!!(focus.held & buttons.D)) - Number(!!(focus.held & buttons.A))
      cue = chooseAnchor(focus, yaw, steer, pitch)
      nextCue = t + 1 / 15
    }
    const anchor = m0.cast.reel ? null : m0.cast.anchor || cue
    if (anchor) {
      const [x, y] = project(anchor.x, anchor.y, anchor.z) || []
      if (x !== undefined) {
        const locked = focus.rope || focus.zipTicks
        ctx.strokeStyle = locked ? '#9efffa' : 'rgba(219,255,254,.85)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(x, y, locked ? 7 : 5, 0, PI * 2)
        ctx.stroke()
        ctx.fillStyle = '#d5ffff'
        ctx.fillRect(x - 1, y - 1, 3, 3)
      }
    }
    const { draw, reel } = m0.cast
    if (draw || reel || focus.miss > 0) {
      ctx.save()
      ctx.strokeStyle =
        focus.miss > 0
          ? '#ff907e'
          : reel && !focus.castQueued
            ? '#ffc777'
            : '#8affe9'
      ctx.lineWidth = 3
      ctx.beginPath()
      const end = focus.miss > 0 ? 1 : draw || reel
      ctx.arc(w * 0.5, h * 0.5, 15, -PI * 0.5, (2 * end - 0.5) * PI)
      ctx.stroke()
      ctx.restore()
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
      if (e.shield) {
        const size = 26 + u * 18
        for (let i = 0; i < 6; i++) {
          const angle = (PI * i) / 3 - PI / 2
          ctx.lineTo(size * cos(angle), size * sin(angle))
        }
        ctx.closePath()
        ctx.fillStyle = 'rgba(70,179,255,.2)'
        ctx.fill()
        ctx.stroke()
        ctx.restore()
        continue
      }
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
  return { menu, game, burst, shield }
}
