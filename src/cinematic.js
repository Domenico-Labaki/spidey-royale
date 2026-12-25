import * as T from 'three'
import { heroes } from './fighters.js'
import { clamp, dice } from './island.js'

const { sin, cos, PI, hypot, min, max } = Math

// The boundary and rain use world units. The rain volume wraps relative to
// the camera so it follows even the highest traversal routes without popping
// at the edges of the screen. Depth testing leaves nearby fighters clear.
export function weather(scene) {
  const normal = scene.fog.clone()
  const front = new T.Color(0xb34985)
  let haze = 0
  const clock = { value: 0 }
  const boundary = new T.Mesh(
    new T.CylinderGeometry(1, 1, 1, 160, 1, true),
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `
        varying vec3 world;
        void main(){
          world=(modelMatrix*vec4(position,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        uniform float clock;
        varying vec3 world;
        void main(){
          float d=distance(cameraPosition,world);
          float nearWall=1.-smoothstep(12.,175.,d);
          float ray=dot(world.xz,vec2(.61,.79));
          float wave=sin(.51*world.y+.36*sin(.6*ray+clock)-1.8*clock);
          float rim=smoothstep(.88,.995,wave);
          float vein=sin(ray*.18+.47*wave+clock*.72);
          float energy=smoothstep(.81,1.,vein);
          vec3 col=mix(vec3(.74,.04,.49),vec3(1.,.45,.55),rim+.3*energy);
          float wall=.125+nearWall*(.075+rim*.3+energy*.12);
          gl_FragColor=vec4(col,wall*(1.-.72*smoothstep(180.,550.,d)));
        }`,
    }),
  )
  const points = new Float32Array(1152 * 6)
  const random = dice(25)
  for (let i = 0; i < points.length; i += 6) {
    for (let j = 0; j < 3; j++)
      points[i + j] = points[i + j + 3] = random() * 28
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(points, 3))
  const rain = new T.LineSegments(
    geometry,
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float clock;
      out float weight;
      void main(){
        vec3 wind=vec3(7.,-19.,3.7);
        vec3 p=mod(position+wind*clock-cameraPosition+14.,28.)-14.;
        float tip=float(gl_VertexID%2);
        weight=(1.-smoothstep(9.,14.,length(p)))*smoothstep(1.,4.,length(p))*tip;
        gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+p+wind*tip*.033,1.);
      }`,
      fragmentShader: `
      in float weight;
      void main(){gl_FragColor=vec4(1.,.78,.9,.62*weight);}`,
    }),
  )
  rain.frustumCulled = false
  boundary.visible = rain.visible = false
  scene.add(boundary, rain)

  function setFog(u, y = 0) {
    if (!haze && !u) return
    if (u !== haze) scene.fog.color.copy(normal.color).lerp(front, u)
    // Thin the cloud at high altitude so the player can still see their
    // destination on the ground during a steep descent.
    const density = max(normal.density, min(0.011, 1.06 / max(1, y)))
    scene.fog.density = normal.density + (density - normal.density) * u
    scene.userData.storm = haze = u
  }
  return {
    clear() {
      boundary.visible = rain.visible = false
      setFog(0)
    },
    update(g, focus, time, dt, motion, reset) {
      const { x, z, r } = g.ring
      clock.value = motion ? time % 280 : 0
      boundary.visible = g.mode !== 'roam' && r > 0
      if (boundary.visible) {
        boundary.scale.set(r, 1800, r)
        boundary.position.set(x, focus.y, z)
      }
      const outside =
        g.mode !== 'roam' && (!r || hypot(focus.x - x, focus.z - z) > r)
      rain.visible = motion && outside && !focus.swimming
      const target = outside ? 1 : 0
      const fade = reset || !motion ? 1 : 1 - Math.exp(-dt * 12)
      const next = haze + (target - haze) * fade
      setFog(Math.abs(next - target) < 0.002 ? target : next, focus.y)
      return haze
    },
  }
}

// A single depth-tested mesh draws a short ribbon from each boot or a
// wider sweep behind the active fist/heel. Sample the actual animated
// joints so a pivot, a falling kick and a turn all leave different arcs.
export function trails(scene) {
  const count = 15
  const white = new T.Color(0xffffff)
  const colors = heroes.map((q) => new T.Color(q.glow))
  const positions = new T.BufferAttribute(
    new Float32Array(count * 2 * 3 * 3),
    3,
  )
  const shades = new T.BufferAttribute(new Float32Array(count * 2 * 3 * 4), 4)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', positions.setUsage(T.DynamicDrawUsage))
  geo.setAttribute('color', shades.setUsage(T.DynamicDrawUsage))
  const indices = []
  for (let lane = 0; lane < 2; lane++) {
    for (let i = 0; i < count - 1; i++) {
      const a = (lane * count + i) * 3
      indices.push(
        a,
        a + 3,
        a + 1,
        a + 3,
        a + 4,
        a + 1,
        a + 1,
        a + 4,
        a + 2,
        a + 4,
        a + 5,
        a + 2,
      )
    }
  }
  geo.setIndex(indices)
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexColors: true,
      blending: T.NormalBlending,
      fog: false,
      forceSinglePass: true,
    }),
  )
  mesh.frustumCulled = mesh.visible = false
  scene.add(mesh)
  const times = new Float64Array(count)
  const paths = [0, 1].map(() =>
    Array.from({ length: count }, () => new T.Vector3()),
  )
  const eye = new T.Vector3(),
    side = new T.Vector3(),
    tip = new T.Vector3()
  let stamp,
    samples = 0,
    lastTime = 0
  function sample(model, actor, clip, camera, t, speed, reset) {
    const attack = clip && clip.a !== 8 && clip.reach > 0.06
    const flying =
      !actor.ground &&
      !actor.braking &&
      (actor.zipTicks || actor.rope || actor.gliding || actor.diving) &&
      speed > 0.43
    if (reset || t - lastTime > 0.12 || t < lastTime) stamp = null
    mesh.visible = false
    if (!(attack || flying) || !model.root.visible) {
      stamp = null
      return
    }
    const key = attack ? actor.combo || 'attack' : 'flight'
    if (stamp !== key) samples = 0
    stamp = key
    const advance = t - lastTime > 0.012 || !samples
    if (advance) {
      samples = min(count, samples + 1)
      lastTime = t
      times.copyWithin(1, 0, samples - 1)
    }
    times[0] = t
    const power = attack ? chainPower(actor) : actor.zipTicks ? 1 : speed * 0.68
    const width = attack
      ? (0.065 + 0.11 * power) * clip.reach
      : 0.022 + 0.03 * power
    const color = colors[actor.k]
    for (let lane = 0; lane < (attack ? 1 : 2); lane++) {
      const chain = paths[lane]
      model
        .socket(attack ? clip.side : lane ? 1 : -1, !attack || clip.kick)
        .getWorldPosition(tip)
      if (advance) {
        for (let j = samples - 1; j > 0; --j) chain[j].copy(chain[j - 1])
      }
      chain[0].copy(tip)
      for (let j = 0; j < count; ++j) {
        const p = chain[min(j, samples - 1)]
        const offset = (lane * count + j) * 3
        // Fade by elapsed time so a low refresh rate never stretches a
        // short kick or a zip into a seconds-long ribbon.
        const age = j < samples ? t - times[j] : 1
        const strength = max(0, 1 - age / (attack ? 0.16 : 0.23))
        eye.subVectors(camera.position, p)
        side
          .subVectors(
            chain[max(0, min(j - 1, samples - 1))],
            chain[min(samples - 1, j + 1)],
          )
          .cross(eye)
          .normalize()
          .multiplyScalar(width * strength)
        const opacity = strength * (attack ? 0.92 : power * 0.69)
        positions.setXYZ(offset, p.x + side.x, p.y + side.y, p.z + side.z)
        positions.setXYZ(offset + 1, p.x, p.y, p.z)
        positions.setXYZ(offset + 2, p.x - side.x, p.y - side.y, p.z - side.z)
        const spine = j < 2 && attack ? white : color
        shades.setXYZW(offset, color.r, color.g, color.b, 0)
        shades.setXYZW(offset + 1, spine.r, spine.g, spine.b, opacity)
        shades.setXYZW(offset + 2, color.r, color.g, color.b, 0)
      }
    }
    geo.setDrawRange(0, (count - 1) * 12 * (attack ? 1 : 2))
    positions.needsUpdate = shades.needsUpdate = true
    mesh.visible = samples > 1
  }
  return {
    sample,
    clear() {
      stamp = null
      mesh.visible = false
    },
  }
}

// Ignore route prefixes and the pursuit jump when scaling real contacts.
export function chainPower(a) {
  let hits = 0
  if (a?.combo)
    for (const key of a.combo) if (key === 'M' || key === 'N') hits++
  return min(
    1,
    0.25 * max(1, hits) + (a?.action === 5 || a?.action === 15 ? 0.2 : 0),
  )
}

// Composite behind all tactical cues. Cache the radial masks at resize
// instead of rerasterising a full-screen gradient for every combat event.
export function accents(ctx) {
  const events = []
  let edge,
    strike,
    impulse = 0
  const rays = []
  const random = dice(277)
  for (let j = 0; j < 48; ++j) {
    const a = random() * PI * 2
    rays.push({
      x: sin(a),
      y: cos(a),
      offset: random(),
      length: random(),
      rate: random(),
    })
  }
  function resize() {
    edge = ctx.createRadialGradient(0, 0, 0.18, 0, 0, 0.68)
    edge.addColorStop(0, '#8b14331b')
    edge.addColorStop(0.5, '#9b14343f')
    edge.addColorStop(0.86, '#e1134b8c')
    edge.addColorStop(1, '#ff275aca')
    strike = ctx.createRadialGradient(0, 0, 0, 0, 0, 46)
    strike.addColorStop(0, '#fff')
    strike.addColorStop(0.18, '#fff3cbef')
    strike.addColorStop(0.49, '#ffd18c68')
    strike.addColorStop(1, '#ffad6700')
  }
  function burst(target, k, boom, source, shield = false) {
    const power = boom ? 1 : chainPower(source)
    const vertical =
      source?.action === 4
        ? -1
        : source?.action === 5 || source?.action === 15
          ? 1
          : 0
    events.push({
      x: target.x,
      y: target.y + (vertical > 0 ? 0.38 : 0.65),
      z: target.z,
      age: 0,
      power,
      boom,
      shield,
      vertical,
      angle: source?.yaw || 0,
      actor: source?.id,
      target: target.id,
      color: shield ? '#6bdcff' : heroes[k].glow,
    })
    if (source) impulse = max(impulse, power)
  }
  function contact(actor, tip, target) {
    // Hold the spark in the world after contact, even when a launcher
    // or a slam sends the recipient clear of the original impact.
    for (const e of events) {
      if (e.age || e.actor !== actor.id || e.target !== actor.focus) continue
      const mix = tip.distanceToSquared(target) > 2 ? 0 : 0.45
      e.x = target.x + (tip.x - target.x) * mix
      e.y = target.y + (tip.y - target.y) * mix
      e.z = target.z + (tip.z - target.z) * mix
    }
  }
  function shield(a) {
    burst(a, 0, false, null, true)
  }
  function lens(dt) {
    const now = impulse
    impulse *= Math.exp(-dt * 14)
    return now
  }
  function clear() {
    events.length = 0
    impulse = 0
  }
  function draw(w, h, t, dt, motion, focus, yaw, pace, haze, project) {
    if (haze) {
      ctx.save()
      ctx.scale(w, h)
      ctx.translate(0.5, 0.5)
      ctx.globalAlpha = haze * (motion ? 0.92 + 0.08 * sin(t * 4) : 1)
      ctx.fillStyle = edge
      ctx.fillRect(-0.5, -0.5, 1, 1)
      ctx.restore()
    }
    const zip = focus.zipTicks > 0
    if (
      motion &&
      pace > 0.48 &&
      (zip || focus.rope || focus.gliding || focus.diving || focus.vy < -18)
    ) {
      const weight = zip ? 1 : clamp((pace - 0.48) * 1.7, 0, 1)
      const side = (focus.vx * cos(yaw) + focus.vz * sin(yaw)) / 32
      const x = clamp(0.5 + side * 0.36, 0.27, 0.73),
        y = clamp(0.5 - focus.vy * 0.008, 0.28, 0.72)
      ctx.save()
      ctx.fillStyle = '#efffff'
      for (const ray of rays) {
        const f = (ray.offset + t * (1.35 + ray.rate)) % 1
        const r = 0.29 + f * 0.35,
          len = 0.018 + (0.024 + weight * 0.065) * ray.length
        const cx = w * (0.5 + ray.x * r),
          cy = h * (0.5 + ray.y * r)
        const offset = (0.9 + 1.75 * ray.length) * weight
        ctx.globalAlpha = weight * (0.16 + 0.28 * ray.rate) * sin(f * PI)
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(
          cx + (cx - w * x) * len * 2 - ray.y * offset,
          cy + (cy - h * y) * len * 2 + ray.x * offset,
        )
        ctx.lineTo(
          cx + (cx - w * x) * len * 2 + ray.y * offset,
          cy + (cy - h * y) * len * 2 - ray.x * offset,
        )
        ctx.fill()
      }
      ctx.restore()
    }
    for (let i = events.length - 1; i >= 0; --i) {
      const e = events[i]
      e.age += dt
      const u = e.age / (e.boom ? 0.54 : 0.24 + 0.11 * e.power)
      if (u >= 1) {
        events.splice(i, 1)
        continue
      }
      const pt = project(e.x, e.y, e.z)
      if (!pt) continue
      const scale =
        clamp(h / 795, 0.56, 1.45) * (e.boom ? 1.68 : 0.66 + 0.52 * e.power)
      ctx.save()
      ctx.translate(pt[0], pt[1])
      ctx.scale(scale, scale)
      ctx.globalAlpha = 1 - u
      ctx.strokeStyle = e.color
      ctx.lineWidth = 3
      if (e.shield) {
        const size = 31 + (motion ? u * 22 : 0)
        ctx.beginPath()
        for (let j = 0; j < 6; j++) {
          const angle = (PI * j) / 3 - PI / 2
          ctx.lineTo(size * cos(angle), size * sin(angle))
        }
        ctx.closePath()
        ctx.fillStyle = 'rgba(70,179,255,.2)'
        ctx.fill()
        ctx.stroke()
      } else {
        // A short core followed by glancing crescents and scattered sparks.
        // The projected strike direction determines the outgoing spray.
        const spread = motion ? Math.sqrt(u) : 0.37
        const strength = motion ? 1 : 0.5
        const side = sin(e.angle - yaw)
        const skew = e.vertical ? (e.vertical * PI) / 2 : side < 0 ? PI : 0
        ctx.rotate(skew - 0.19)
        ctx.globalAlpha = strength * max(0, 1 - u * 3)
        ctx.fillStyle = strike
        ctx.fillRect(-46, -46, 92, 92)
        const radius = 10 + spread * 83
        ctx.globalAlpha = strength * (1 - u) ** 2
        ctx.beginPath()
        ctx.ellipse(0, 0, radius * 0.47, radius * 0.91, 0, -1.2, 1.52)
        ctx.stroke()
        if (e.power >= 0.5) {
          ctx.beginPath()
          ctx.lineWidth = 1.6
          ctx.strokeStyle = '#fff5dd'
          ctx.ellipse(0, 0, radius * 0.56, radius * 1.05, 0.24, -1.88, 0.9)
          ctx.stroke()
        }
        const total = 8 + Math.floor(e.power * 15)
        for (let j = 0; j < total; j++) {
          const ray = rays[j]
          const r = 8 + spread * (29 + ray.length * 98)
          const length = 3 + (1 - u) * (8 + ray.rate * 29)
          const dx = ray.x + 0.26,
            dy = ray.y
          const x = r * dx,
            y = r * dy
          const wide = 0.8 + (1 - u) * 2.1
          ctx.globalAlpha = strength * (1 - u)
          ctx.fillStyle =
            j % 3 === 1 ? '#fff2b8' : j % 3 === 2 ? e.color : '#fff'
          ctx.beginPath()
          ctx.moveTo(x + dx * length, y + dy * length)
          ctx.lineTo(x - dy * wide, y + dx * wide)
          ctx.lineTo(x - dx * length * 0.4, y - dy * length * 0.4)
          ctx.lineTo(x + dy * wide, y - dx * wide)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  }
  return { resize, burst, contact, shield, clear, lens, draw }
}
