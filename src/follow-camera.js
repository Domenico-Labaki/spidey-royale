import { Vector3 } from 'three'
import { clamp } from './island.js'

// Back the lens up along the manual sightline. A finite swept radius
// covers the near plane when a roof corner falls between two samples.
export function clearDistance(center, ray, limit, surface) {
  const steps = Math.ceil(limit / 0.118)
  const blocked = (d) =>
    surface(center.x + ray.x * d, center.z + ray.z * d, 0.145) >
    center.y + ray.y * d - 0.13
  let last = 0.06
  for (let i = 1; i <= steps; i++) {
    let d = (limit * i) / steps
    if (blocked(d)) {
      for (let j = 0; j < 4; j++) {
        const mid = (last + d) * 0.5
        if (blocked(mid)) d = mid
        else last = mid
      }
      return last
    }
    last = d
  }
  return limit
}

export function followCamera(camera, floor, waterline) {
  let distance = 0,
    height = 0,
    speed = 0,
    last = null
  const center = new Vector3(),
    ray = new Vector3(),
    previous = new Vector3()
  let base = 0
  const surface = (x, z, r) => floor(x, z, r) || base
  return function frame(fighter, position, yaw, pitch, dt, reduce, reset) {
    const underwater = fighter.swimming && position.y < waterline - 0.32
    base = underwater
      ? waterline - 6
      : fighter.swimming || position.y < 0
        ? waterline
        : 0
    const snap =
      reset || last !== fighter.id || previous.distanceToSquared(position) > 100
    last = fighter.id
    previous.copy(position)
    const ease = (rate) => (snap ? 1 : -Math.expm1(-rate * dt))
    const velocity = Math.hypot(fighter.vx, fighter.vz, fighter.vy * 0.65)
    const pace = clamp((velocity - 3) / 15, 0, 1)
    speed = reduce ? 0 : speed + (pace - speed) * ease(4.8)
    const rise = fighter.swimming
      ? 0.41
      : fighter.ledge
        ? 0.89
        : fighter.climbing
          ? 0.8
          : 0.705
    height += (rise - height) * ease(18)
    center.set(position.x, position.y + height, position.z)
    const angle = clamp(pitch + 0.17, -1.16, 1.28)
    ray.set(
      -Math.sin(yaw) * Math.cos(angle),
      Math.sin(angle),
      Math.cos(yaw) * Math.cos(angle),
    )
    const maximum = (camera.aspect < 1 ? 3.76 : 2.92) + speed * 1.2
    const safe = clearDistance(center, ray, maximum, surface)
    // Retraction precedes rendering on the very first obstruction frame.
    // Uncovering the horizon is slower and never snaps the camera outward.
    distance = Math.min(safe, distance + (safe - distance) * ease(6.6))
    camera.position.copy(center).addScaledVector(ray, distance)
    // The water surface is passable. Stay on the swimmer's side of it,
    // then aim parallel to the original sightline to preserve manual look.
    if (underwater && camera.position.y > waterline - 0.14) {
      camera.position.y = waterline - 0.14
      center.copy(camera.position).sub(ray)
    }
    camera.lookAt(center)
    const fov = 64 + speed * 5.5
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    return distance > 0.51
  }
}
