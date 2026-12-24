import { Bone, Quaternion, Vector3 } from 'three'
import defs from './bones.json' with { type: 'json' }

// Keep joint construction independent of WebGL. The pose tests can use
// precisely the same skeleton, distances and shape-specific pivots.
export function skeletonFor(body, shape) {
  const bones = {},
    pivots = {}
  for (const [name, , ...poses] of defs) {
    const bone = (bones[name] = new Bone())
    bone.name = name
    pivots[name] = new Vector3(...poses[shape])
  }
  for (const [name, parent] of defs) {
    const bone = bones[name]
    bone.position.copy(pivots[name])
    if (parent) {
      bones[parent].add(bone)
      bone.position.sub(pivots[parent])
    } else body.add(bone)
  }
  return bones
}

export function limbPairs(bones) {
  return [-1, 1].map((s) => {
    const key = s === 1 ? 'l' : 'r'
    const [arm, fore, fist, leg, shin, foot] = [
      'upperarm',
      'lowerarm',
      'hand',
      'thigh',
      'calf',
      'foot',
    ].map((n) => bones[n + '_' + key])
    const down = new Vector3(0, -1, 0)
    const vertical = (bone, q) =>
      new Quaternion().setFromUnitVectors(
        bone.position.clone().applyQuaternion(q).normalize(),
        down,
      )
    const identity = new Quaternion()
    const armQ = vertical(fore, identity),
      legQ = vertical(shin, identity)
    const fingers = []
    for (const digit of ['index', 'middle', 'ring', 'pinky'])
      for (let n = 1; n <= 3; n++)
        fingers.push(bones[digit + '_0' + n + '_' + key])
    return {
      s,
      arm,
      fore,
      fist,
      leg,
      shin,
      foot,
      fingers,
      armQ,
      legQ,
      foreQ: vertical(fist, armQ),
      calfQ: vertical(foot, legQ),
    }
  })
}

// Analytic two-link solve. The pole determines which way the elbow or
// knee bends. Work in model space to avoid traversing costumes per joint.
const Q = Quaternion,
  V = Vector3
const direction = new V(),
  bend = new V(),
  elbow = new V(),
  distal = new V(),
  axis = new V()
const upper = new Q(),
  lower = new Q(),
  inverse = new Q()
export function jointChain(first, second, end) {
  const a = second.position.length(),
    b = end.position.length()
  const firstAxis = second.position.clone().normalize()
  const secondAxis = end.position.clone().normalize()
  return function solve(origin, parent, target, pole, endOrientation) {
    direction.subVectors(target, origin)
    const raw = direction.length()
    if (raw < 1e-6) direction.set(0, -1, 0)
    else direction.multiplyScalar(1 / raw)
    const reach = Math.max(
      Math.abs(a - b) + 0.04,
      Math.min(raw, a + b - 0.0005),
    )
    const along = (a * a + reach * reach - b * b) / (2 * reach)
    bend.copy(pole).addScaledVector(direction, -pole.dot(direction))
    if (bend.lengthSq() < 1e-6) {
      if (Math.abs(direction.z) < 0.9) bend.set(0, 0, 1)
      else bend.set(0, 1, 0)
      bend.addScaledVector(direction, -bend.dot(direction))
    }
    elbow
      .copy(direction)
      .multiplyScalar(along)
      .addScaledVector(
        bend.normalize(),
        Math.sqrt(Math.max(0, a * a - along * along)),
      )
    distal.copy(direction).multiplyScalar(reach).sub(elbow).normalize()
    // Use shortest local rotations, so that a crossing forearm keeps
    // its natural twist relative to the upper arm.
    axis.copy(firstAxis).applyQuaternion(parent)
    upper.setFromUnitVectors(axis, elbow.normalize()).multiply(parent)
    first.quaternion.copy(inverse.copy(parent).invert()).multiply(upper)
    axis.copy(secondAxis).applyQuaternion(upper)
    lower.setFromUnitVectors(axis, distal).multiply(upper)
    second.quaternion.copy(inverse.copy(upper).invert()).multiply(lower)
    if (endOrientation)
      end.quaternion.copy(inverse.copy(lower).invert()).multiply(endOrientation)
    else end.quaternion.identity()
  }
}
