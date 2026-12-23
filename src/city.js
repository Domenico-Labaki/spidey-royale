import { outerCity } from './boroughs.js'
import { daylight, atmosphere, shaded } from './daylight.js'
import { harbor } from './harbor.js'
import { streetscape } from './streetscape.js'
import * as T from 'three'
import { blocks, dice, bridges, floor, start, spawnLots } from './island.js'
import { basemap, WIDTH, HEIGHT, OFFSET } from './cartography.js'
import { skyline } from './skyline.js'
import { statue } from './statue.js'
const { PI } = Math
const rng = dice(731)
export function texture(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'), w, h)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
export function halo() {
  return texture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, '#fff')
    r.addColorStop(0.14, '#ffffffaa')
    r.addColorStop(0.55, '#ffffff28')
    r.addColorStop(1, '#ffffff00')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
  })
}
// Six masonry and curtain wall systems, painted at a fixed architectural scale.
// Insets, sills and blinds tile at the same height on adjacent elevations.
function facade(k) {
  const [stone, trim, window, glass] = [
    ['#c6b9a5', '#eee0c9', '#212f3a', '#688799'],
    ['#436478', '#90a6b2', '#33596d', '#97bbcf'],
    ['#9b614b', '#b78b6c', '#23343c', '#5c7a88'],
    ['#8e8378', '#c4b6a1', '#2d3d48', '#86a1ac'],
    ['#49525b', '#70818e', '#1f3644', '#56788b'],
    ['#ac8970', '#e5c8a2', '#223b47', '#7595aa'],
  ][k]
  const curtain = k === 1 || k === 4
  const tex = texture(512, 1024, (g, w, h) => {
    g.fillStyle = stone
    g.fillRect(0, 0, w, h)
    if (k === 2 || k === 5)
      for (let row = 0; row < h / 4; row++)
        for (let col = -1; col < w / 12; col++) {
          g.fillStyle = rng() < 0.5 ? '#34181339' : '#ead6b123'
          g.fillRect(col * 12 + (row % 2) * 6, row * 4, 11, 3.5)
        }
    for (let row = 0; row < 16; row++) {
      const y = row * 64
      g.fillStyle = '#1e283937'
      g.fillRect(0, y, w, 2)
      if (!curtain && row % 4 === 0) {
        g.fillStyle = '#3c2d2888'
        g.fillRect(0, y, w, 7)
        g.fillStyle = trim
        g.fillRect(0, y, w, 4)
      }
      for (let col = 0; col < 8; col++) {
        const x = 64 * col,
          border = curtain ? 2 : k === 2 ? 13 : k === 0 ? 14 : 8
        const l = x + border,
          r = x + 64 - border,
          t = y + (curtain ? 3 : 12),
          b = y + (curtain ? 59 : 54)
        g.fillStyle = '#0f1e29'
        g.fillRect(l - 2, t - 2, r - l + 4, b - t + 5)
        g.fillStyle = trim
        g.fillRect(l - 4, b + 1, r - l + 8, 3)
        g.fillStyle = '#281e235c'
        g.fillRect(l - 3, b + 4, r - l + 7, 3)
        const gradient = g.createLinearGradient(l, t, l + 6, b)
        gradient.addColorStop(0, window)
        gradient.addColorStop(1, glass)
        g.fillStyle = gradient
        g.fillRect(l, t, r - l, b - t)
        g.fillStyle = rng() < 0.53 ? '#c2e9ff' : '#0b1217'
        g.globalAlpha = rng() * 0.37
        g.fillRect(l, t, r - l, b - t)
        g.globalAlpha = 1
        if (rng() < 0.36) {
          const ht = 3 + rng() * 27
          g.fillStyle = rng() < 0.48 ? '#e6e0d9a8' : '#2b353eb2'
          g.fillRect(l, t, r - l, ht)
          g.fillStyle = '#27363b66'
          for (let j = 0; j < ht; j += 3) g.fillRect(l, t + j, r - l, 1)
        }
        g.fillStyle = '#041219dc'
        if (k !== 2) g.fillRect(x + 31, t, 2, b - t)
        if (k !== 1) g.fillRect(l, t + 17, r - l, 2)
        g.fillStyle = '#1726308a'
        g.fillRect(l, t, r - l, 3)
        g.fillRect(l, t, 2, b - t)
        g.fillStyle = trim
        g.fillRect(x, y, curtain ? 2 : 3, 64)
        g.fillStyle = '#302b294b'
        g.fillRect(x + 3, y, 2, 64)
        if (!curtain && rng() < 0.11) {
          g.fillStyle = '#0b171eb8'
          g.fillRect(l + 1, b - 8, 22, 15)
          g.fillStyle = '#b9b7ad'
          g.fillRect(l, b - 9, 20, 12)
          g.fillStyle = '#343333'
          for (let j = 1; j < 6; j++) g.fillRect(l + 1, b - 10 + 2 * j, 17, 1)
        }
      }
    }
  })
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  return new T.MeshBasicMaterial({ map: tex })
}
// Group static props by material for drawing and by neighbourhood for
// visibility. Only repack the instance buffers when a cell enters or leaves
// the camera frustum. This avoids issuing a draw for every block.
function propBatch(scene, { geo, mat, cells }) {
  let count = 0
  const chunks = []
  geo.computeBoundingBox()
  const extent = new T.Box3()
  for (const { items, reach } of cells.values()) {
    const bounds = new T.Box3()
    const transforms = new Float32Array(items.length * 16)
    const colors = new Float32Array(items.length * 3)
    items.forEach(([matrix, color], i) => {
      bounds.union(extent.copy(geo.boundingBox).applyMatrix4(matrix))
      matrix.toArray(transforms, 16 * i)
      color.toArray(colors, 3 * i)
    })
    count += items.length
    chunks.push({ transforms, colors, bounds, reach, visible: false })
  }
  const mesh = new T.InstancedMesh(geo, mat, count)
  mesh.instanceColor = new T.InstancedBufferAttribute(
    new Float32Array(count * 3),
    3,
  )
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.visible = false
  scene.add(mesh)
  return (camera, frustum) => {
    let dirty = false
    for (const part of chunks) {
      const show =
        part.bounds.distanceToPoint(camera.position) < part.reach &&
        frustum.intersectsBox(part.bounds)
      if (show !== part.visible) {
        dirty = true
        part.visible = show
      }
    }
    if (!dirty) return
    mesh.count = 0
    for (const part of chunks) {
      if (!part.visible) continue
      mesh.instanceMatrix.array.set(part.transforms, 16 * mesh.count)
      mesh.instanceColor.array.set(part.colors, 3 * mesh.count)
      mesh.count += part.colors.length / 3
    }
    mesh.visible = mesh.count > 0
    if (!mesh.visible) return
    for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, attr.itemSize * mesh.count)
      attr.needsUpdate = true
    }
  }
}

export function city(scene) {
  const shadow = daylight(scene),
    updateSky = atmosphere(scene),
    updateWater = harbor(scene, shadow)
  const groups = new Map(),
    box = new T.BoxGeometry(),
    tube = new T.CylinderGeometry(0.5, 0.5, 1, 10)
  const cap = new T.ConeGeometry(0.5, 1, 12)
  const wall = Array.from({ length: 6 }, (_, k) => facade(k))
  const solid = shaded(new T.MeshLambertMaterial(), shadow),
    trim = new T.MeshBasicMaterial()
  const d = new T.Object3D()
  function add(
    x,
    y,
    z,
    w,
    h,
    l,
    col,
    mat = solid,
    geo = box,
    angle = 0,
    tilt = 0,
  ) {
    const key = mat.id + ':' + geo.id
    if (!groups.has(key)) groups.set(key, { mat, geo, cells: new Map() })
    const cells = groups.get(key).cells
    // Subpixel coping fades into the roof at distance. Keep large structures
    // such as bridge spans and landmark spires all the way to the skyline.
    const reach = h < 0.18 && l < 0.2 ? 360 : 835
    const bin =
      Math.floor(x / 128) + 1000 * Math.floor(z / 128) + reach * 100000
    if (!cells.has(bin)) cells.set(bin, { items: [], reach })
    d.position.set(x, y, z)
    d.scale.set(w, h, l)
    d.rotation.set(0, angle, tilt)
    d.updateMatrix()
    cells.get(bin).items.push([d.matrix.clone(), new T.Color(col)])
  }
  const signs = [
    'NOVA',
    'GHOST',
    '24 : 7',
    'NIGHT SHIFT',
    'M O T O',
    '421',
    'RUSH',
    'VELO',
    'NEON',
    'EAST',
    'ZENITH',
  ]
  const signsM = signs.map(
    (s, i) =>
      new T.MeshBasicMaterial({
        map: texture(512, 160, (g) => {
          g.fillStyle = ['#fb5034', '#19c7cd', '#f24186', '#ffc147'][i % 4]
          g.fillRect(0, 0, 512, 160)
          g.fillStyle = '#251534'
          g.font = 'italic 900 105px Arial'
          g.textAlign = 'center'
          g.fillText(s, 256, 119, 472)
          g.fillRect(0, 145, 512, 6)
        }),
      }),
  )
  const updateSkyline = skyline(scene, wall, shadow),
    updateStreets = streetscape(scene, shadow),
    updateOuter = outerCity(scene, updateSkyline.material, updateStreets)
  const geoMap = new T.CanvasTexture(basemap())
  geoMap.colorSpace = T.SRGBColorSpace
  geoMap.anisotropy = 8
  const ground = new T.Mesh(
    new T.PlaneGeometry(WIDTH, HEIGHT),
    shaded(new T.MeshBasicMaterial({ map: geoMap, alphaTest: 0.4 }), shadow),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.z = -OFFSET
  scene.add(ground)
  const updateStatue = statue(scene)
  const glowMap = halo(),
    beacon = new T.MeshBasicMaterial({
      map: glowMap,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
  const clearRoofs = new Set(spawnLots)
  for (const b of blocks) {
    const { x, z, h, w, d: l, style: k, landmark } = b
    if (b.statue || b.torch || b === start) continue

    if (h > 54 && !clearRoofs.has(b)) {
      add(x, h + 4.5, z, 0.11, 9, 0.11, 0x24142a)
      add(x, h + 9, z, 0.24, 0.26, 0.24, 0xff673f, trim)
      add(x, h + 9, z, 2.3, 2.3, 1, 0xff4127, beacon, billboard)
    }
    if (landmark && h > 80) {
      const levels = landmark === 'Chrysler' ? 7 : 4
      for (let j = 0; j < levels; j++) {
        const size = Math.min(w, l, 14) * (0.76 - (j * 0.65) / levels)
        if (landmark === 'Chrysler')
          add(x, h + j * 3 + 1.5, z, size, 3, size, 0xaaa4a1, solid, tube)
        else add(x, h + j * 3 + 1.5, z, size, 3, size, 0xa8a192)
        add(
          x,
          h + (j + 1) * 3,
          z,
          size + 0.14,
          0.31,
          size + 0.14,
          landmark === 'Empire State'
            ? [0x84deff, 0x84deff, 0xffe8c5, 0xf64c49][j]
            : 0xffd89e,
          trim,
          landmark === 'Chrysler' ? tube : box,
        )
      }
      add(x, h + 17, z, 0.61, 33, 0.61, 0xe8cad1)
      add(x, h + 34, z, 1, 1, 1, 0xff6433, trim)
    }
    if (h > 23 && Math.hypot(x + 121, z + 66) < 42 && rng() < 0.82) {
      let best = 0,
        at = 0
      for (let i = 0; i < b.p.length; i += 2) {
        const j = (i + 2) % b.p.length,
          edge = Math.hypot(b.p[i] - b.p[j], b.p[i + 1] - b.p[j + 1])
        if (edge > best) {
          best = edge
          at = i
        }
      }
      const j = (at + 2) % b.p.length,
        ang = -Math.atan2(b.p[at + 1] - b.p[j + 1], b.p[at] - b.p[j])
      const size = Math.min(best * 0.87, 12)
      if (size >= 4)
        add(
          (b.p[at] + b.p[j]) / 2,
          h * 0.57,
          (b.p[at + 1] + b.p[j + 1]) / 2,
          size,
          size * 0.33,
          0.3,
          0xffffff,
          signsM[Math.floor(rng() * signs.length)],
          box,
          ang,
        )
    }
    if (h > 18 && !landmark && w > 5 && l > 5 && b.p.length < 19) {
      // A raised coping around the actual footprint casts a lip on upper windows.
      const rim = k === 2 || k === 5 ? 0x926f5b : 0x9b9e9f
      for (let i = 0; i < b.p.length; i += 2) {
        const j = (i + 2) % b.p.length,
          dx = b.p[j] - b.p[i],
          dz = b.p[j + 1] - b.p[i + 1]
        add(
          b.p[i] + dx / 2,
          h + 0.032,
          b.p[i + 1] + dz / 2,
          Math.hypot(dx, dz) + 0.1,
          0.173,
          0.191,
          rim,
          solid,
          box,
          -Math.atan2(dz, dx),
        )
      }
    }
    if (
      clearRoofs.has(b) ||
      w < 6 ||
      l < 6 ||
      h < 15 ||
      rng() > 0.56 ||
      floor(x, z) !== h
    )
      continue
    if (rng() < 0.54) {
      add(x - 1.4, h + 0.49, z, 1.92, 0.96, 1.47, 0x878b8c)
      add(x - 1.4, h + 0.088, z, 2.08, 0.176, 1.59, 0x454849)
      for (let i = -1; i < 2; i++)
        add(
          x - 1.4,
          h + 0.52 + i * 0.15,
          z + 0.746,
          1.47,
          0.08,
          0.042,
          0x383c41,
        )
      add(x - 1.4, h + 1, z, 0.98, 0.12, 0.98, 0x292539, solid, tube)
    } else {
      for (const a of [-0.61, 0.61])
        for (const b of [-0.61, 0.61])
          add(x + 1 + a, h + 0.51, z + b, 0.124, 1.06, 0.124, 0x394046)
      add(x + 1, h + 2.2, z, 2.3, 2.51, 2.3, 0x805945, solid, tube)
      for (const y of [1.03, 1.67, 2.48, 3.29])
        add(x + 1, h + y, z, 2.355, 0.089, 2.355, 0x373c3d, solid, tube)
      add(x + 1, h + 3.79, z, 2.62, 0.79, 2.62, 0x40454a, solid, cap)
    }
  }
  for (const [x, z, a, b] of bridges) {
    const len = Math.hypot(x - a, z - b),
      ang = -Math.atan2(b - z, a - x)
    add((x + a) / 2, 3, (z + b) / 2, len, 2, 9, 0x5a5365, solid, box, ang)
    for (const side of [-4, 4])
      for (let j = 0; j <= 24; j++) {
        const f = 0.2 + (0.6 * j) / 24,
          xx = x + (a - x) * f + side * Math.sin(ang),
          zz = z + (b - z) * f + side * Math.cos(ang),
          ht = 9 + 25 * ((j - 12) / 12) ** 2
        add(
          xx,
          (ht + 4) / 2,
          zz,
          j % 24 ? 0.19 : 2.2,
          ht - 4,
          j % 24 ? 0.19 : 2.2,
          0x3b3449,
        )
        if (j < 24) {
          const next = 9 + 25 * ((j - 11) / 12) ** 2,
            dy = next - ht,
            dx = (len * 0.6) / 24
          add(
            xx + (Math.cos(ang) * dx) / 2,
            ht + dy / 2,
            zz - (Math.sin(ang) * dx) / 2,
            Math.hypot(dx, dy) + 0.06,
            0.29,
            0.29,
            0x53565a,
            solid,
            box,
            ang,
            Math.atan2(dy, dx),
          )
        }
        if (j === 24 || j === 0) {
          const s = j === 24 ? 1 : -1,
            span = 0.2 * len
          add(
            xx + (s * Math.cos(ang) * span) / 2,
            19,
            zz - (s * Math.sin(ang) * span) / 2,
            Math.hypot(span, 30),
            0.29,
            0.29,
            0x53565a,
            solid,
            box,
            ang,
            -s * Math.atan2(30, span),
          )
          add(
            xx - Math.sin(ang) * side,
            31,
            zz - Math.cos(ang) * side,
            2.38,
            1.68,
            9.91,
            0x5e6468,
            solid,
            box,
            ang,
          )
          add(
            xx - Math.sin(ang) * side,
            16,
            zz - Math.cos(ang) * side,
            2.38,
            1.01,
            9.91,
            0x5e6468,
            solid,
            box,
            ang,
          )
        }
      }
  }
  for (const [x, z] of [
    [-71, 1581],
    [-200, 1681],
    [-341, 1823],
    [17, 1807],
  ]) {
    add(x, 0.3, z, 6, 2, 18, 0xff8f26)
    add(x, 2, z, 5, 2, 12, 0xd5c5af)
    add(x, 3, z, 5.2, 0.82, 12.1, 0x263953)
    add(x, 4, z, 5.3, 0.64, 12.5, 0xffebc4)
  }
  const batches = Array.from(groups.values(), (group) =>
    propBatch(scene, group),
  )
  groups.clear()
  return (t, cam, focus, frustum) => {
    for (const update of batches) update(cam, frustum)
    updateSkyline(cam)
    updateStatue(t)
    updateWater(t, focus)
    updateSky(t, cam)
    updateStreets(t, cam, frustum)
    updateOuter(cam,!focus)
  }
}
const billboard = new T.PlaneGeometry()
