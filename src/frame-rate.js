// Keep one render deadline across the menu, the match and spectating.
// Accumulating deadlines avoids dropping to 48 fps on a 144 Hz display.
// Drop missed slots after a stall, preserving real elapsed simulation time.
export function frameLimiter() {
  const interval = 1000 / 60
  let next = -Infinity
  return (now) => {
    if (now + 0.2 < next) return false
    if (now - next >= interval) next = now
    next += interval
    return true
  }
}
