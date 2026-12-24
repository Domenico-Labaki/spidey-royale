// Use elapsed monotonic time, not a rounded 33 ms interval that gradually
// outruns the clients. Limit catch-up after sleep to avoid a runaway backlog.
export function runClock(step, sample) {
  const period = 1000 / 30
  let target = performance.now() + period,
    timer
  function run() {
    const now = performance.now()
    const delay = now - target
    if (delay >= 0) {
      step()
      sample?.(performance.now() - now, delay)
      target = (delay > 3 * period ? now : target) + period
    }
    timer = setTimeout(run, Math.max(1, target - performance.now()))
  }
  timer = setTimeout(run, period)
  return () => clearTimeout(timer)
}
