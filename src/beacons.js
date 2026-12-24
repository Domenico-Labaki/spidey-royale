import * as T from 'three'
import { rig, fighterScale } from './rig.js'
import { powers, marks, tracked } from './discovery.js'

const { sin, cos, PI, hypot } = Math
const mat = (color, lit = true) =>
  lit
    ? new T.MeshStandardMaterial({ color, roughness: 0.37, metalness: 0.48 })
    : new T.MeshBasicMaterial({ color })
const make = (parent, geo, material, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, material)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}
const box = (p, m, a, b, c, x = 0, y = 0, z = 0) =>
  make(p, new T.BoxGeometry(a, b, c), m, x, y, z)
function beacon(data) {
  const q = new T.Group(),
    ink = mat('#16233d'),
    metal = mat('#758598'),
    glow = mat(data.color, false)
  const pulse = new T.MeshBasicMaterial({
    color: data.color,
    transparent: true,
    opacity: 0.26,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  if (data.kind === 'race') {
    make(q, new T.TorusGeometry(9, 0.13, 6, 72), glow)
    make(q, new T.TorusGeometry(9.15, 0.44, 6, 72), pulse)
    for (let i = 0; i < 8; i++) {
      const arc = make(
        q,
        new T.TorusGeometry(9.95, 0.18, 5, 8, PI * 0.16),
        glow,
      )
      arc.rotation.z = PI * 0.25 * i
    }
  } else if (data.kind === 'drone' && !data.dropped) {
    const shell = make(q, new T.IcosahedronGeometry(0.9, 1), ink)
    shell.scale.set(1.45, 0.58, 1)
    box(q, glow, 1.15, 0.13, 1.62)
    box(q, metal, 0.91, 0.65, 0.92, 0, -0.57)
    box(q, glow, 0.32, 0.67, 0.95, 0, -0.57)
    for (const s of [-1, 1]) {
      box(q, metal, 1.1, 0.15, 0.53, s * 1.2, 0.11)
      make(
        q,
        new T.TorusGeometry(0.73, 0.13, 7, 24),
        ink,
        s * 2,
        0.16,
      ).rotation.x = PI / 2
      make(
        q,
        new T.TorusGeometry(0.59, 0.07, 7, 24),
        glow,
        s * 2,
        0.15,
      ).rotation.x = PI / 2
      make(
        q,
        new T.CylinderGeometry(0.53, 0.86, 1.68, 12, 1, true),
        pulse,
        s * 2,
        -0.68,
      )
    }
  } else {
    const g = new T.Group()
    q.add(g)
    g.position.y = data.dropped ? -0.56 : 0.03
    box(g, ink, 1.44, 0.94, 1, 0, 0.56)
    box(g, metal, 1.55, 0.12, 1.1, 0, 0.22)
    box(g, glow, 1.46, 0.075, 1.02, 0, 0.88)
    box(g, metal, 1.55, 0.17, 1.09, 0, 1.02)
    for (const s of [-1, 1]) {
      box(g, ink, 0.15, 1.12, 1.14, s * 0.55, 0.57)
      box(g, glow, 0.05, 1.15, 1.16, s * 0.55, 0.57)
      const x = box(g, glow, 0.22, 0.22, 0.035, 0, 0.58, 0.52 * s)
      x.rotation.z = PI * 0.25
    }
    make(g, new T.RingGeometry(1.25, 1.36, 40), glow, 0, 0.055).rotation.x =
      -PI / 2
    make(g, new T.CylinderGeometry(0.1, 0.35, 5, 12, 1, true), pulse, 0, 3.5)
    const flag = make(g, new T.OctahedronGeometry(0.31), glow, 0, 2.1)
    flag.scale.y = 1.5
    if (data.kind === 'fort') g.scale.setScalar(1.65)
  }
  return q
}

function aura() {
  const root = new T.Group()
  const m = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color() } },
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec3 n;varying vec3 eye;void main(){n=normalMatrix*normal;vec4 pt=modelViewMatrix*vec4(position,1.);eye=-pt.xyz;gl_Position=projectionMatrix*pt;}',
    fragmentShader:
      'uniform vec3 tint;varying vec3 n;varying vec3 eye;void main(){float r=1.-max(0.,dot(normalize(eye),normalize(n)));gl_FragColor=vec4(tint,.04+.8*pow(r,2.));}',
  })
  const field = make(root, new T.SphereGeometry(1.46, 22, 14), m, 0, 1)
  const spin = new T.Group()
  root.add(spin)
  for (let i = 0; i < 4; i++) {
    const ring = make(
      spin,
      new T.TorusGeometry(0.89, 0.019, 4, 18, 2.2),
      mat('#ffffff', false),
      0,
      0.26 + i * 0.5,
    )
    ring.rotation.set(PI * 0.46, 0, i * 1.78)
  }
  return {
    root,
    play(p, t) {
      root.position.set(p.x, p.y, p.z)
      const color = powers[p.boost].color
      field.visible = p.boost === 2
      m.uniforms.tint.value.set(color)
      spin.rotation.y = t * 6
      for (const ring of spin.children) ring.material.color.set(color)
    },
  }
}

export function beacons(scene) {
  const layer = new T.Group()
  scene.add(layer)
  const pool = new Map(),
    actors = new Map()
  const flare = make(
    layer,
    new T.CylinderGeometry(0.26, 1, 55, 10),
    new T.MeshBasicMaterial({
      color: '#ffa95a',
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  let game
  function reset(g) {
    for (const a of actors.values()) {
      if (a.decoy) {
        layer.remove(a.decoy.root)
        a.decoy.dispose()
        a.shade.dispose()
      }
      if (a.aura) {
        layer.remove(a.aura.root)
        a.aura.root.traverse((m) => {
          if (m.isMesh) {
            m.geometry.dispose()
            m.material.dispose()
          }
        })
      }
    }
    actors.clear()
    game = g
  }
  function show(g, focus, t, cam) {
    if (game !== g) reset(g)
    layer.visible = true
    flare.visible = g.flare > g.t
    if (flare.visible) {
      const fort = g.jobs.fort
      flare.position.set(fort.x, fort.y + 27, fort.z)
      flare.material.opacity =
        Math.min(0.78, (g.flare - g.t) * 0.25) * (0.8 + 0.2 * sin(15 * t))
    }
    for (const o of pool.values()) o.visible = false
    const list = marks(g, focus),
      goal = tracked(g, focus, list)
    if (goal && goal.kind === 'race') {
      const lane = g.jobs.lanes[goal.lane]
      const end = lane[focus.gate + 1]
      if (end) {
        for (let i = 1; i < 9; i++) {
          const key = 'trail' + i
          let light = pool.get(key)
          if (!light) {
            light = make(
              layer,
              new T.OctahedronGeometry(0.5),
              mat('#90ffed', false),
            )
            pool.set(key, light)
          }
          light.visible = true
          light.position.copy(goal).lerp(end, i / 9)
          light.scale.setScalar(0.96 + 0.49 * sin(t * 5 - i))
          light.rotation.y = t * 2
        }
      }
    }
    for (const a of list) {
      const key =
        a.kind +
        ':' +
        (a.index ?? a.lane ?? '') +
        ':' +
        a.color +
        ':' +
        !!a.dropped
      let q = pool.get(key)
      if (!q) {
        q = beacon(a)
        layer.add(q)
        pool.set(key, q)
      }
      q.visible = true
      q.position.set(a.x, a.y, a.z)
      if (a.kind === 'race') {
        q.rotation.y = Math.atan2(cam.position.x - a.x, cam.position.z - a.z)
        q.rotation.z = t * 0.51
      } else if (a.kind === 'drone' && !a.dropped) {
        q.rotation.y = a.yaw
        q.rotation.z = sin(t * 3) * 0.18
      } else {
        q.children[0].children.at(-1).rotation.y = t * 2
        q.children[0].children.at(-1).position.y = 2.1 + 0.23 * sin(t * 3.6)
      }
    }
    for (const a of g.actors) {
      if (a.hench) continue
      if (!actors.has(a.id)) actors.set(a.id, { trail: [], last: -1 })
      const o = actors.get(a.id)
      if (o.aura) o.aura.root.visible = false
      if (o.decoy) o.decoy.root.visible = false
      if (!a.hp) continue
      if (o.last !== g.tick) {
        o.last = g.tick
        o.trail.push({
          tick: g.tick,
          x: a.x,
          y: a.y,
          z: a.z,
          vx: a.vx,
          vz: a.vz,
          vy: a.vy,
          yaw: a.yaw,
          action: a.action,
          anim: a.anim,
          rope: a.rope,
          gliding: a.gliding,
          ground: a.ground,
          wall: a.wall,
          swimming: a.swimming,
          climbing: a.climbing,
        })
        while (o.trail.length > 2 && o.trail[1].tick < g.tick - 90)
          o.trail.shift()
      }
      if (!a.boost || hypot(a.x - focus.x, a.z - focus.z) > 170) continue
      if (a.boost === 3) {
        if (!o.decoy) {
          o.decoy = rig(a.k, false, false)
          const shade = new T.MeshBasicMaterial({
            color: 0xc9a4ff,
            transparent: true,
            opacity: 0.59,
            depthWrite: false,
          })
          o.shade = shade
          o.decoy.root.traverse((m) => {
            if (m.isMesh) m.material = shade
          })
          layer.add(o.decoy.root)
        }
        const b = o.trail[0]
        const model = o.decoy
        model.root.visible = true
        model.root.position.set(b.x, b.y, b.z)
        model.root.rotation.y = PI - b.yaw
        model.root.scale.setScalar(fighterScale)
        model.pose(b, t)
      } else {
        if (!o.aura) {
          o.aura = aura()
          o.aura.root.scale.setScalar(fighterScale)
          layer.add(o.aura.root)
        }
        o.aura.root.visible = true
        o.aura.play(a, t)
      }
    }
    return goal
  }
  return {
    show,
    hide: () => {
      layer.visible = false
    },
  }
}

export function waypoint(ctx, goal, p, project, yaw, w, h) {
  if (!goal) return
  const dx = goal.x - p.x,
    dz = goal.z - p.z,
    dy = goal.y - p.y,
    d = Math.round(hypot(dx, dy, dz))
  const theta = Math.atan2(dx, -dz) - yaw
  const xy = project(goal.x, goal.y + (goal.kind === 'race' ? 10 : 4), goal.z)
  let [x, y] = xy || [0, 0]
  const off = !xy || x < 65 || x > w - 65 || y < h * 0.19 || y > h * 0.84
  if (off) {
    x = w / 2 + Math.min(w * 0.4, w / 2 - 66) * sin(theta)
    y = h / 2 - h * 0.27 * cos(theta)
    if (!xy && cos(theta) > 0.35) y = dy > 0 ? h * 0.23 : h * 0.8
  }
  const label = goal.label.toUpperCase() + '   ' + d + ' M'
  ctx.save()
  ctx.translate(x, y)
  ctx.font = '800 15px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'center'
  const span = ctx.measureText(label).width / 2 + 10
  ctx.fillStyle = '#100e26df'
  ctx.fillRect(-span, -31, 2 * span, 21)
  ctx.fillStyle = goal.color
  ctx.fillText(label, 0, -15)
  if (off) ctx.rotate(theta + PI)
  ctx.lineWidth = 2
  ctx.strokeStyle = '#171326'
  ctx.beginPath()
  ctx.moveTo(-7, -5)
  ctx.lineTo(0, 6)
  ctx.lineTo(7, -5)
  ctx.lineTo(0, -2)
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  ctx.restore()
  return { x: x - span, y: y - 32, right: x + span, bottom: y + 6 }
}
