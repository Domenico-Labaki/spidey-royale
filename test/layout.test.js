import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  actions,
  classic,
  mnb,
  rebind,
  savedLayout,
  shortcuts,
} from '../src/layout.js'
import {
  keyboard,
  moveKeys,
  commandStream,
  cameraKeys,
} from '../src/controls.js'
import { routes, buttons as K } from '../src/fighters.js'

test('M N B are literal keys, Shift never changes an attack, arrows move the camera alone', () => {
  const kb = keyboard(),
    camera = cameraKeys()
  assert.equal(kb.down('ShiftLeft'), K.Shift)
  assert.equal(kb.down('ShiftRight'), 0)
  for (const k of 'MNB') {
    assert.equal(kb.down('Key' + k), K[k])
    assert.equal(kb.down('Key' + k), 0)
    assert.equal(kb.up('Key' + k), K[k])
  }
  assert.equal(kb.up('ShiftLeft'), 0)
  assert.equal(kb.up('ShiftRight'), K.Shift)
  assert.equal(kb.down('ArrowRight'), 0)
  assert.ok(camera.down('ArrowRight'))
  camera.up('ArrowRight')
  assert.ok(camera.step(0.01).yaw > 0)
  assert.equal(camera.step(0.01), null)
  assert.equal(kb.mask(), 0)
})
test('saved layouts migrate old presets and avoid conflicts', () => {
  assert.deepEqual(savedLayout(undefined), mnb)
  const old = {
    strike: 'M',
    launch: 'N',
    use: 'B',
    map: 'G',
    moves: 'L',
    track: 'T',
  }
  assert.deepEqual(savedLayout(JSON.stringify(old)), mnb)
  assert.equal(savedLayout(JSON.stringify({ ...old, strike: 'H' })).strike, 'H')
  for (const preset of [classic, mnb]) {
    for (const k of Object.keys(actions)) {
      const next = rebind(preset, k, 'H')
      assert.equal(next[k], 'H')
      assert.deepEqual(savedLayout(JSON.stringify(next)), next)
      assert.equal(rebind(preset, k, 'W'), null)
      assert.equal(
        new Set(Object.values(next)).size,
        Object.keys(actions).length,
      )
    }
    assert.equal(
      rebind(preset, 'mobility', preset.utility).utility,
      preset.mobility,
    )
    for (let i = 0; i < 4; i++)
      for (const row of routes(i)) {
        for (const device of ['keyboard', 'pad', 'touch']) {
          const sequence = moveKeys(row.code, device, i, preset)
          assert.ok(sequence.length && sequence.every(Boolean))
        }
      }
  }
  assert.deepEqual(moveKeys('MNJMN'), ['M', 'N', 'Shift', 'M', 'N'])
  assert.deepEqual(moveKeys('gNdN'), ['S + N', 'S + N'])
  assert.deepEqual(moveKeys('cM', 'pad'), ['B', 'X'])
})
test('two rapid press/release cycles keep their own camera angles and a cancel clears pending inputs', () => {
  const q = commandStream()
  for (const yaw of [1, 2]) {
    q.change(16, 0, 17, yaw, 0.3)
    q.change(0, 16, 1, 9, 0.8)
  }
  for (const yaw of [1, 2])
    assert.deepEqual(q.sample(0, 0, 0), {
      mask: 1,
      tap: yaw === 1 ? K.Space : K.Space | K.Brake,
      release: 16,
      yaw,
      pitch: 0.3,
    })
  assert.equal(q.sample(1, 2, 3).tap, 0)
  q.change(64, 0, 64, 0, 0)
  q.reset()
  assert.ok(q.sample(0, 0, 0).cancel)
  assert.equal(q.sample(0, 0, 0).tap, 0)
})

test('five action letters preserve both presets and prior custom combat bindings', () => {
  const old = {
    strike: 'J',
    launch: 'K',
    dodge: 'L',
    map: 'M',
    use: 'E',
    sprint: 'Q',
    moves: 'B',
  }
  assert.deepEqual(savedLayout(JSON.stringify(old)), classic)
  assert.equal(savedLayout(JSON.stringify({ ...old, strike: 'X' })).strike, 'X')
  for (const layout of [mnb, classic, rebind(mnb, 'utility', 'P')]) {
    const kb = keyboard(layout),
      key = 'Key' + layout.utility
    const accepted = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(
      (k) => kb.accepts('Key' + k) && !'WASD'.includes(k),
    )
    assert.equal(accepted.length, 5)
    assert.equal(kb.down(key), 0)
    kb.up(key)
    assert.equal(kb.consumeUI(), 'map')
    for (const [slot, expected] of [
      ['strike', K.Use],
      ['launch', K.R],
      ['dodge', 'moves'],
      ['mobility', 'track'],
    ]) {
      const letter = 'Key' + layout[slot]
      kb.down(key)
      assert.ok(kb.shortcutsHeld())
      const bit = kb.down(letter)
      if (typeof expected === 'number') assert.equal(bit, expected)
      else assert.equal(kb.consumeUI(), expected)
      assert.equal(kb.down(letter), 0)
      kb.up(key)
      assert.equal(kb.consumeUI(), '')
      assert.equal(kb.mask(), bit)
      assert.equal(kb.up(letter), bit)
      assert.equal(kb.mask(), 0)
    }
    kb.down(key)
    kb.reset()
    kb.up(key)
    assert.equal(kb.consumeUI(), '')
    assert.equal(
      shortcuts(layout).power,
      layout.utility + ' + ' + layout.launch,
    )
  }
})
test('mobility is chosen on the press and cannot auto-climb on contact', () => {
  const kb = keyboard()
  const a = { ground: true }
  assert.equal(kb.down('KeyJ', a), K.Sprint)
  a.wall = true
  assert.equal(kb.mask(), K.Sprint)
  kb.up('KeyJ')
  assert.equal(kb.down('KeyJ', a), K.Climb | K.Sprint)
  kb.up('KeyJ')
  for (const [state, expected] of [
    [{ ground: false }, K.Ctrl],
    [{ swimming: true }, K.Ctrl],
    [{ rope: {} }, K.Sprint],
    [{ gliding: true }, K.Sprint],
  ]) {
    assert.equal(kb.down('KeyJ', state), expected)
    assert.equal(kb.up('KeyJ'), expected)
  }
})
