import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { roads, parks } from './cartography.js'
import { floor, land, dice } from './island.js'
import { shaded, sunlight } from './daylight.js'
import { regionSize } from './regions.js'
const { sin, cos, PI, hypot } = Math

// Each instance represents the full vehicle or fixture. Bake in the subtle
// variation of the materials without splitting the batch into separate draws.
function model() {
  const pieces = []
  function add(g, color, x, y, z) {
    const c = new T.Color(color),
      a = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i)
    g.setAttribute('color', new T.BufferAttribute(a, 3))
    pieces.push(g.translate(x, y, z))
  }
  function box(x, y, z, w, h, d, c, a = 0) {
    add(new T.BoxGeometry(w, h, d).rotateZ(a), c, x, y, z)
  }
  function round(x, y, z, r, b, h, c, wheel = false) {
    const g = new T.CylinderGeometry(r, b, h, 10)
    if (wheel) g.rotateX(PI / 2)
    add(g, c, x, y, z)
  }
  function finish() {
    // Keep indexed vehicle geometry so the vertex shader can reuse corners.
    return mergeGeometries(
      pieces.every((g) => g.index)
        ? pieces
        : pieces.map((g) => (g.index ? g.toNonIndexed() : g)),
    )
  }
  return { add, box, round, finish }
}

function car(paint, k) {
  const { box, round, finish, add } = model(),
    van = k === 3,
    taxi = !k
  const rubber = 0x181d22,
    rim = 0xabb6c0,
    glass = 0x263c51
  const hood = van ? 0.57 : 0.46,
    roof = van ? 0.95 : k === 2 ? 0.66 : 0.74
  const body = new T.BoxGeometry(2.17, 0.315, 0.896, 4, 1, 2)
  let p = body.attributes.position
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getX(i)) > 1) p.setZ(i, p.getZ(i) * 0.91)
    if (p.getY(i) > 0) p.setY(i, p.getY(i) - 0.038 * Math.abs(p.getX(i)))
  }
  body.computeVertexNormals()
  add(body, paint, 0, hood - 0.157, 0)
  box(0, 0.185, 0, 2.174, 0.087, 0.88, rubber)
  const cabin = new T.BoxGeometry(1.53, roof - hood + 0.035, 0.829)
  p = cabin.attributes.position
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > 0) {
      p.setX(i, p.getX(i) + (p.getX(i) > 0 ? -0.295 : van ? 0.044 : 0.227))
      p.setZ(i, p.getZ(i) * 0.89)
    }
  cabin.computeVertexNormals()
  add(cabin, glass, -0.107, (roof + hood) / 2 - 0.017, 0)
  box(van ? -0.233 : -0.142, roof, 0, van ? 1.206 : 1.02, 0.057, 0.751, paint)
  if (van) box(-0.572, 0.64, 0, 0.557, 0.504, 0.791, paint)
  if (taxi) {
    box(-0.057, roof + 0.09, 0, 0.28, 0.141, 0.51, 0xfff5c7)
    box(-0.057, roof + 0.026, 0, 0.334, 0.035, 0.55, rubber)
  }
  for (const s of [-1, 1]) {
    for (const end of [-1, 1]) {
      round(end * 0.713, 0.175, 0.396 * s, 0.173, 0.173, 0.15, rubber, true)
      round(end * 0.713, 0.175, 0.477 * s, 0.104, 0.104, 0.018, rim, true)
      round(end * 0.713, 0.175, 0.49 * s, 0.055, 0.055, 0.02, 0x526378, true)
      box(end * 0.28, hood - 0.105, 0.451 * s, 0.09, 0.02, 0.016, rim)
    }
    box(-0.174, (hood + roof) / 2, 0.398 * s, 0.049, roof - hood, 0.037, paint)
    box(0.427, hood + 0.046, 0.467 * s, 0.11, 0.067, 0.117, paint)
    box(1.077, hood - 0.13, 0.271 * s, 0.038, 0.102, 0.217, 0xfffce8)
    box(-1.082, hood - 0.124, 0.29 * s, 0.042, 0.124, 0.197, 0xd2251d)
    box(-0.012, 0.24, 0.446 * s, 1.065, 0.022, 0.014, rim)
    if (taxi)
      for (let j = 0; j < 10; j++)
        box(
          -0.456 + j * 0.082,
          0.312 + (j % 2) * 0.04,
          0.455 * s,
          0.07,
          0.039,
          0.008,
          rubber,
        )
  }
  box(1.09, hood - 0.145, 0, 0.018, 0.112, 0.286, rubber)
  box(-1.093, 0.295, 0, 0.013, 0.085, 0.205, 0xf6b83c)
  return finish()
}
function tree(seed) {
  const { add, box, round, finish } = model(),
    rng = dice(seed + 173)
  round(0, 1.12, 0, 0.066, 0.155, 2.24, 0x574538)
  for (let i = 0; i < 7; i++) {
    const a = i * 2.399,
      y = i === 6 ? 3.67 : 2.17 + rng() * 0.91,
      r = i === 6 ? 0 : 0.66 + 0.16 * rng()
    const g = new T.IcosahedronGeometry(0.81 + rng() * 0.31, 0)
    const p = g.attributes.position
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j)
      const n = 0.98 + 0.17 * sin(9 * x + 27 * y - 36 * z)
      p.setXYZ(j, x * n, y * n * 1.19, z * n)
    }
    g.computeVertexNormals()
    add(
      g,
      [0x547c35, 0x739746, 0x406635, 0x729944, 0x88a43f, 0x527533, 0x94ad4d][i],
      r * cos(a),
      y,
      r * sin(a),
    )
    if (i < 2)
      box(
        (i - 0.5) * 0.53,
        1.74,
        0,
        0.098,
        1.32,
        0.1,
        0x564438,
        (0.5 - i) * 1.06,
      )
  }
  return finish()
}
function lamp(signal) {
  const { box, round, finish } = model()
  const metal = 0x404b52
  round(0, 1.595, 0, 0.044, 0.074, 3.19, metal)
  round(0, 0.27, 0, 0.108, 0.135, 0.54, 0x384048)
  box(0, 3.158, -0.557, 0.077, 0.073, 1.15, metal)
  box(0, 3.13, -1.024, 0.28, 0.113, 0.56, 0x5c656a)
  box(0, 3.066, -1.022, 0.23, 0.045, 0.481, 0xfffcec)
  if (signal) {
    box(0, 2.777, -1, 0.241, 0.681, 0.286, 0xe3a01e)
    for (const side of [-1, 1]) {
      box(0.126 * side, 2.777, -1, 0.063, 0.621, 0.228, 0x222b31)
      for (let i = 0; i < 3; i++)
        box(
          0.171 * side,
          2.575 + i * 0.197,
          -1,
          0.056,
          0.142,
          0.142,
          [0x32fd99, 0x584a2a, 0x591e24][i],
        )
      box(0.042 * side, 2.328, -0.162, 0.023, 0.018, 0.811, 0xddecdc)
      box(0.042 * side, 2.171, -0.162, 0.023, 0.018, 0.811, 0xddecdc)
    }
    box(0, 2.25, -0.162, 0.069, 0.252, 0.884, 0x126442)
    round(0.41, 0.231, 0, 0.096, 0.11, 0.462, 0xb53825)
    round(0.41, 0.467, 0, 0.072, 0.129, 0.115, 0x37424c)
    box(0.41, 0.354, 0, 0.37, 0.089, 0.091, 0x76251a)
  }
  return finish()
}

function paving(scene, shadow) {
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide })
  mat.onBeforeCompile = (s) => {
    s.uniforms.shadeMap = { value: shadow }
    s.vertexShader =
      'attribute vec4 road;varying vec4 lane;varying vec3 point;\n' +
      s.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n point=position;lane=road;',
      )
    s.fragmentShader =
      sunlight +
      'varying vec4 lane;varying vec3 point;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `
   float u=lane.x,side=abs(lane.y),edge=lane.z-side,len=lane.w;
   float end=min(u,len-u);
   vec3 seed=fract(floor(point.xzx*41.)*.1031);
   seed+=dot(seed,seed.yzx+33.33);
   float grit=fract((seed.x+seed.y)*seed.z);
   float aa=clamp(fwidth(side)*.55,.003,.10);
   float marks=1.-smoothstep(.027-aa,.038+aa,abs(side-.063));
   float laneStripe=1.-smoothstep(.02-aa,.043+aa,abs(edge-.176));
   float xwalk=smoothstep(.087-aa,.103+aa,abs(fract(lane.y*2.1)-.5));
   float damp=1.-smoothstep(.1,.6,abs(edge-.49));
   vec3 color=vec3(.089,.099,.111)*(.96-.24*damp);
   if(end>3.18&&lane.z>1.24){
     color=mix(color,vec3(.86,.57,.067),marks);
     color=mix(color,vec3(.73,.72,.65),laneStripe*.89);
   }
   if(len>9.3&&lane.z>1.15&&edge>.076){
    float zebra=step(1.89,end)*step(end,2.958)*xwalk;
    color=mix(color,vec3(.75,.751,.714),max(zebra,step(abs(end-3.163),.062)));
   }
   if(edge<0.){
    float joint=step(.968,fract(u*.69));
    color=vec3(.481,.477,.446)*(1.-.37*joint);
    if(edge>-.058)color=vec3(.173,.165,.157);
    else if(edge>-.135)color=vec3(.59,.592,.57);
   }
   float near=1.-smoothstep(13.,42.,length(cameraPosition-point));
   diffuseColor.rgb=color*solar(sunlight(point))*(1.+(grit-.5)*.309*near);
  `,
      )
  }
  const groups = new Map()
  function strip(x, z, dx, dz, len, w) {
    const key = Math.floor(x / 116) + 1000 * Math.floor(z / 116)
    if (!groups.has(key)) groups.set(key, { v: [], uv: [], ix: [] })
    const { v, uv, ix } = groups.get(key)
    function row(a, b, low, high, y) {
      const n = v.length / 3
      for (const u of [a, b])
        for (const side of [low, high]) {
          v.push(x + dx * u - dz * side, y, z + dz * u + dx * side)
          uv.push(u, side, w, len)
        }
      ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
    }
    row(-0.04, len + 0.04, -w, w, 0.012 + w * 0.003)
    if (len > 6)
      for (const side of [-1, 1])
        row(2.15, len - 2.15, w * side, (w + 0.74) * side, 0.04)
  }
  function finish() {
    const meshes = []
    for (const { v, uv, ix } of groups.values()) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
      g.setAttribute('road', new T.Float32BufferAttribute(uv, 4))
      g.setIndex(ix)
      const m = new T.Mesh(g, mat)
      g.computeBoundingSphere()
      m.matrixAutoUpdate = false
      meshes.push(m)
      scene.add(m)
    }
    groups.clear()
    const update = (cam) => {
      for (const mesh of meshes) {
        const { center, radius } = mesh.geometry.boundingSphere
        mesh.visible =
          center.distanceToSquared(cam.position) < (radius + 177) ** 2
      }
    }
    update.dispose = () => {
      for (const m of meshes) {
        scene.remove(m)
        m.geometry.dispose()
      }
      mat.dispose()
    }
    return update
  }
  return { strip, finish }
}

export function streetscape(scene, shadow) {
  const cells = new Set(),
    surfaces = new Set()
  const mat = shaded(new T.MeshLambertMaterial({ vertexColors: true }), shadow)
  const mesh = (g, n) => {
    const m = new T.InstancedMesh(g, mat, n)
    m.frustumCulled = false
    m.matrixAutoUpdate = false
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(m)
    return m
  }
  const autos = [0xe8a517, 0x374956, 0xb23226, 0xece9e1].map((color, i) =>
    mesh(car(color, i), 90),
  )
  const props = [
    mesh(lamp(false), 275),
    mesh(lamp(true), 240),
    mesh(tree(0), 860),
    mesh(tree(1), 860),
  ]
  const lightTree = model()
  lightTree.add(new T.IcosahedronGeometry(1.48, 0), 0x648638, 0, 2.51, 0)
  const distant = mesh(lightTree.finish(), 2250)
  const transform = new T.Matrix4(),
    scale = new T.Vector3()
  const shadowDisk = new T.InstancedMesh(
    new T.CircleGeometry(1, 10).rotateX(-PI / 2),
    new T.MeshBasicMaterial({
      color: 0x12181f,
      transparent: true,
      opacity: 0.39,
      depthWrite: false,
    }),
    1300,
  )
  const all = [...autos, ...props, distant, shadowDisk]
  shadowDisk.instanceMatrix.setUsage(T.DynamicDrawUsage)
  shadowDisk.frustumCulled = false
  scene.add(shadowDisk)
  // Keep the collision system independent of decorative geometry. Each
  // streamed tile owns its road meshes and its entries in the shared batches.
  function extend(tile) {
    const rng = dice(tile ? tile.x * 137 + tile.z * 151 + 413 : 642)
    const ground = paving(scene, shadow),
      local = new Map()
    const owns = (x, z) =>
      x >= tile.x &&
      x < tile.x + regionSize &&
      z >= tile.z &&
      z < tile.z + regionSize
    function cell(x, z) {
      const i = Math.floor(x / 96),
        j = Math.floor(z / 96),
        key = i + 1000 * j
      let c = local.get(key)
      if (!c) {
        c = { x: i * 96 + 48, z: j * 96 + 48, objects: [], tracks: [] }
        local.set(key, c)
        cells.add(c)
      }
      return c
    }
    function treeAt(x, z, size) {
      if (floor(x, z) || !land(x, z)) return
      cell(x, z).objects.push({
        x,
        z,
        ang: rng() * PI,
        m: props[rng() < 0.5 ? 2 : 3],
        size,
      })
    }
    function street(x, z, a, b, w) {
      const cx = (x + a) / 2,
        cz = (z + b) / 2
      if (tile && !owns(cx, cz)) return
      const len = hypot(x - a, z - b)
      if (len < 0.04 || !land(cx, cz)) return
      const dx = (a - x) / len,
        dz = (b - z) / len,
        ang = -Math.atan2(dz, dx)
      ground.strip(x, z, dx, dz, len, w)
      if (len < 9) return
      const s = rng() < 0.5 ? 1 : -1
      if (w > 1.08 && rng() < 0.79) {
        const m = autos[rng() < 0.42 ? 0 : 1 + Math.floor(rng() * 3)]
        cell(x, z).tracks.push({
          x,
          z,
          dx,
          dz,
          ang,
          len,
          s,
          offset: w * 0.47,
          m,
          phase: rng(),
          speed: 3.7 + rng() * 3,
        })
      }
      if (rng() < 0.64) {
        const signal = w > 1.42 && rng() < 0.51
        const step = signal ? 2.83 : len * 0.5
        const lx = x + dx * step - s * dz * (w + 0.35),
          lz = z + dz * step + s * dx * (w + 0.35)
        if (!floor(lx, lz))
          cell(lx, lz).objects.push({
            x: lx,
            z: lz,
            ang: ang + (s < 0 ? PI : 0),
            m: props[signal ? 1 : 0],
            size: 1,
          })
      }
      if (rng() < 0.37)
        treeAt(
          (x + a) / 2 + s * dz * (w + 0.61),
          (z + b) / 2 - s * dx * (w + 0.61),
          0.65 + rng() * 0.35,
        )
    }

    if (tile) {
      for (const { w, p } of tile.roads)
        for (let j = 0; j < p.length - 2; j += 2)
          street(p[j], p[j + 1], p[j + 2], p[j + 3], w / 2)
      for (const p of tile.parks)
        for (let j = 0; j < p.length; j += 6)
          if (owns(p[j], p[j + 1])) treeAt(p[j], p[j + 1], 0.86 + rng() * 0.46)
    } else {
      for (const row of roads)
        for (let j = 1; j < row.length - 2; j += 2)
          street(
            row[j] / 10,
            row[j + 1] / 10,
            row[j + 2] / 10,
            row[j + 3] / 10,
            row[0] / 20,
          )
      for (const p of parks)
        for (let j = 0; j < p.length; j += 6)
          treeAt(p[j] / 10, p[j + 1] / 10, 0.86 + rng() * 0.46)
      for (let i = 0; i < 1790; i++) {
        const x = -179 + rng() * 170,
          z = -1153 + rng() * 842
        if (
          sin(x * 0.13 + z * 0.061) + sin(z * 0.074 - x * 0.015) < -0.38 ||
          hypot((x + 93) / 64, (z + 867) / 59) < 1 ||
          hypot((x + 110) / 43, (z + 568) / 27) < 1 ||
          hypot((x + 52) / 23, (z + 331) / 11) < 1
        )
          continue
        treeAt(x, z, 0.96 + rng() * 0.87)
      }
      for (let i = 0; i < 38; i++)
        treeAt(-290 + rng() * 15, 1829 + rng() * 24, 0.82 + rng() * 0.27)
    }
    const roadsHere = ground.finish()
    surfaces.add(roadsHere)
    return () => {
      for (const c of local.values()) cells.delete(c)
      surfaces.delete(roadsHere)
      roadsHere.dispose()
    }
  }
  extend(null)
  function place(m, x, z, ang, size, car = false) {
    if (m.count >= m.instanceMatrix.count) return
    // All street objects rotate only about Y. Build that transform once
    // and reuse its orientation for the contact shadow.
    transform.makeRotationY(ang).setPosition(x, car ? 0.021 : 0.042, z)
    if (size !== 1) transform.scale(scale.setScalar(size))
    m.setMatrixAt(m.count++, transform)
    if ((!car && m !== props[2] && m !== props[3]) || shadowDisk.count >= 1300)
      return
    if (car) transform.setPosition(x, 0.034, z).scale(scale.set(1.31, 1, 0.564))
    else
      transform
        .setPosition(x - size * 0.69, 0.051, z + size * 1.2)
        .scale(scale.set(1.51, 1 / size, 1.31))
    shadowDisk.setMatrixAt(shadowDisk.count++, transform)
  }
  const bounds = new T.Sphere()
  function visible(frustum, x, y, z, radius) {
    bounds.center.set(x, y, z)
    bounds.radius = radius
    return frustum.intersectsSphere(bounds)
  }
  function update(t, cam, frustum) {
    for (const draw of surfaces) draw(cam)
    for (const m of all) m.count = 0
    const { x: cx, y: cy, z: cz } = cam.position
    for (const cell of cells) {
      const dx = cell.x - cx,
        dz = cell.z - cz,
        range = dx * dx + dz * dz + cy * cy
      // Cell corners lie at most 68 m from the centre. Cars can move
      // past those corners, so test their current location separately.
      if (range > (515 + 68) ** 2) continue
      if (visible(frustum, cell.x, 3, cell.z, 79))
        for (const { x, z, ang, m, size } of cell.objects) {
          const tree = m === props[2] || m === props[3]
          const distance = (x - cx) ** 2 + (z - cz) ** 2 + cy * cy
          if (
            distance >= (tree ? 515 : 78) ** 2 ||
            !visible(frustum, x, 2 * size, z, 4.5 * size)
          )
            continue
          if (distance < (tree ? 150 : 78) ** 2) place(m, x, z, ang, size)
          else if (tree && distance < 515 ** 2) place(distant, x, z, ang, size)
        }
      if (range > (117 + 68) ** 2) continue
      for (const {
        x,
        z,
        dx,
        dz,
        ang,
        len,
        s,
        offset,
        m,
        speed,
        phase,
      } of cell.tracks) {
        if ((cx - x) ** 2 + (cz - z) ** 2 + cy * cy > 117 ** 2) continue
        const u = (phase + (t * speed) / len) % 1,
          f = (s > 0 ? u : 1 - u) * len
        const px = x + dx * f - s * dz * offset,
          pz = z + dz * f + s * dx * offset
        if (!visible(frustum, px, 0.5, pz, 1.65)) continue
        place(m, px, pz, ang + (s > 0 ? 0 : PI), 1, true)
      }
    }
    for (const m of all) {
      m.visible = m.count > 0
      if (!m.visible) continue
      const matrix = m.instanceMatrix
      matrix.clearUpdateRanges()
      matrix.addUpdateRange(0, 16 * m.count)
      matrix.needsUpdate = true
    }
  }
  update.extend = extend
  return update
}
