import { newer, readControls } from '../src/wire.js'
import { buttons } from '../src/fighters.js'
const attacks = buttons.M | buttons.N | buttons.B
const maxAge = 22 // 22 simulation steps, just under the 750 ms stall timeout
const neutral = (yaw) => ({
  yaw,
  pitch: 0,
  mask: 0,
  tap: 0,
  release: 0,
  cancel: true,
})

// The simulation consumes a complete intent per tick. WebSocket messages can
// arrive in batches, including multiple presses aimed at different surfaces.
// Acknowledge a press only after consumption, never merely after arrival.
export class InputQueue {
  constructor(yaw = 0) {
    this.input = neutral(yaw)
    this.queue = []
    this.heldTicks = 0
    this.ack = 0
    this.received = null
    this.mask = 0
  }
  cancel(seq = this.received) {
    this.input = neutral(this.input.yaw)
    this.mask = 0
    this.charges = null
    this.cancelQueued = true
    this.queue.length = 0
    this.heldTicks = 0
    this.ack = seq ?? 0
  }
  receive(buf, tick) {
    const frame = readControls(buf)
    if (!frame || (this.received != null && !newer(frame.seq, this.received)))
      return false
    this.received = frame.seq
    if (
      frame.cancel ||
      this.queue.length >= maxAge ||
      (frame.tick != null && ((tick - frame.tick) & 65535) > maxAge)
    ) {
      this.cancel()
      return true
    }
    // Explicit edges handle an entire tap completed between two render frames.
    // A held key may only become another press if it was also released.
    frame.tap &= ~this.mask | frame.release
    frame.release = (frame.release & this.mask) | (frame.tap & ~frame.mask)
    this.mask = frame.mask
    const tail = this.queue.at(-1)
    if (
      tail &&
      !tail.tap &&
      !tail.release &&
      !frame.tap &&
      !frame.release &&
      frame.mask === tail.mask
    )
      this.queue.pop()
    this.queue.push(frame)
    return true
  }
  next(tick, actor) {
    // A frame received immediately after focus is restored must not skip
    // cancellation of the old charge, buffered strike, or transfer gesture.
    if (this.cancelQueued) {
      this.cancelQueued = false
      return this.input
    }
    if (!this.input.cancel) this.heldTicks++
    const frame = this.queue[0]
    if (frame) {
      if (frame.tick != null && ((tick - frame.tick) & 65535) > maxAge) {
        this.cancel()
        return this.input
      }
      // Preserve the sampled duration of a jump charge or braking hold
      // even when the press and release arrive in one delayed batch.
      this.charges ??= new Map()
      for (const [bit, start] of this.charges) {
        if (!(frame.release & bit)) continue
        const delta = (frame.seq - start.seq) & 65535
        if (delta <= maxAge && tick - start.tick < delta) return this.input
      }
      this.queue.shift()
      for (const bit of [buttons.Space, buttons.Shift]) {
        if (frame.tap & bit) this.charges.set(bit, { seq: frame.seq, tick })
        if (frame.release & bit) this.charges.delete(bit)
      }
      // A throw queued during an old grip cannot turn into an unrelated
      // technique after release. Early presses on the pending grab stay valid.
      const expired = actor?.grip >= 0 && actor.gripUntil <= tick + 1
      if (
        frame.tick != null &&
        frame.parent === this.gripSerial &&
        (expired || (this.released != null && newer(this.released, frame.tick)))
      ) {
        frame.tap &= ~attacks
      }
      this.heldTicks = 0
      this.ack = frame.seq
      this.input = {
        mask: frame.mask,
        tap: 0,
        release: 0,
        yaw: frame.yaw,
        pitch: frame.pitch,
      }
      return frame
    }
    return this.input
  }
}
