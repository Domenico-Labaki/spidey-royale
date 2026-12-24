import { test } from 'node:test'
import assert from 'node:assert/strict'
import { technique, limbs } from '../src/choreography.js'
import { chains, heroes, buttons } from '../src/fighters.js'
import { Arena } from '../src/sim.js'

test('extended moves have reachable prefixes and distinct finite poses for every fighter', () => {
  for (const [k] of heroes.entries()) {
    const poses = new Set()
    for (const [seq] of chains) {
      if (seq.length > 1)
        assert.ok(chains.some(([prefix]) => prefix === seq.slice(0, -1)))
      if (seq.length < 5) continue
      for (const phase of [0, 0.15, 0.45, 0.68, 1]) {
        const frame = technique(seq, k, phase, true)
        const angles = [
          ...Object.values(frame).slice(1),
          ...Object.values(limbs(frame, 1, true, k)),
          ...Object.values(limbs(frame, -1, true, k)),
        ]
        assert.ok(angles.every(Number.isFinite))
        if (phase === 0.45) poses.add(JSON.stringify(angles))
      }
    }
    assert.equal(poses.size, chains.filter(([s]) => s.length >= 5).length)
  }
})

test('one complete six-input combo is survivable, even against the strongest fighter', () => {
  for (const [k] of heroes.entries()) {
    for (const [seq] of chains.filter(([s]) => s.length === 6)) {
      const g = new Arena(
        [
          { name: 'A', k },
          { name: 'B', k: 1 },
        ],
        'royale',
        421,
        false,
      )
      g.actors.length = 2
      const [a, b] = g.actors
      Object.assign(a, { x: 30, y: 242, z: 35, ground: false })
      Object.assign(b, { x: 30, y: 242, z: 30, ground: false })
      for (const key of seq) {
        const before = b.hp
        g.step([{ mask: 0, tap: buttons[key], yaw: 0 }])
        assert.ok(b.hp < before && b.hp > 0)
        for (let tick = 1; tick < 8; tick++) g.step()
      }
      assert.equal(a.combo, seq)
    }
  }
})
