import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { streetscape } from '../src/streetscape.js'
import { stops } from '../src/regions.js'

test('a streamed street unloads its pavement and instances and reloads deterministically', () => {
  const scene = new T.Scene()
  const update = streetscape(scene, null)
  const camera = new T.PerspectiveCamera(65, 16 / 9, 0.08, 3500)
  const [, x, z] = stops[4]
  camera.position.set(x, 6, z + 26)
  const sample = (direction) => {
    camera.lookAt(x, 1, camera.position.z + 26 * direction)
    camera.updateMatrixWorld()
    const projection = new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    )
    update(2, camera, new T.Frustum().setFromProjectionMatrix(projection))
    return scene.children.filter((m) => m.isInstancedMesh).map((m) => m.count)
  }
  const tile = {
    x: 512,
    z: 1024,
    roads: Array.from({ length: 5 }, (_, i) => ({
      w: 3,
      p: new Float32Array([x - 10, z - i * 5, x + 10, z - i * 5]),
    })),
    parks: [new Float32Array([x, z + 4, x + 1, z + 4, x + 1, z + 5])],
  }
  const base = sample(-1)
  const behind = sample(1)
  const n = scene.children.length
  const unload = update.extend(tile)
  const added = scene.children.slice(n)
  assert.ok(added.length > 0)
  let disposed = 0
  for (const mesh of added)
    mesh.geometry.addEventListener('dispose', () => disposed++)
  const visible = sample(-1)
  assert.ok(visible.some((v, i) => v > base[i]))
  assert.deepEqual(sample(1), behind)
  unload()
  assert.equal(disposed, added.length)
  assert.equal(scene.children.length, n)
  assert.deepEqual(sample(-1), base)
  const remove = update.extend(tile)
  assert.deepEqual(sample(-1), visible)
  remove()
})
