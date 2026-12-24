import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classic, mnb, savedLayout, rebind } from '../src/layout.js'
import { keyboard, moveKeys } from '../src/controls.js'
import { chains, buttons } from '../src/fighters.js'
test('MNB strike, launch and use share modifiers and never open map or moves', () => {
  const k = keyboard(mnb)
  for (const [key, action, alt] of [
    ['KeyM', 'Z', 'C'],
    ['KeyN', 'X', 'Q'],
    ['KeyB', 'Use', 'F'],
  ]) {
    assert.equal(k.down(key), buttons[action])
    k.up(key)
    k.down('ShiftLeft')
    assert.equal(k.down(key), buttons[alt])
    assert.equal(k.up('ShiftLeft'), 0)
    assert.equal(k.mask(), buttons[alt])
    k.up(key)
  }
  assert.equal(k.accepts('KeyG'), false)
  assert.equal(k.accepts('KeyL'), false)
})
test('arrows are reserved for look in both layouts, including climb and dive chords', () => {
  for (const layout of [classic, mnb]) {
    const k = keyboard(layout)
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      assert.equal(k.accepts(code), false)
    }
    k.down('KeyW')
    k.down('ShiftLeft')
    assert.equal(k.mask(), buttons.W | buttons.Climb)
    k.mask(true)
    k.up('KeyW')
    assert.equal(k.up('ShiftLeft'), 0)
    for (const order of [
      ['KeyS', 'ShiftLeft'],
      ['ShiftRight', 'KeyS'],
    ]) {
      for (const code of order) k.down(code)
      assert.equal(k.mask(), buttons.Ctrl)
      for (const code of order) assert.equal(k.up(code), 0)
    }
  }
})
test('custom layouts swap conflicts, handle aliases and invalid saves, and label every combo correctly', () => {
  const swapped = rebind(mnb, 'moves', 'M')
  assert.equal(swapped.strike, 'L')
  assert.equal(rebind(swapped, 'moves', 'W'), null)
  assert.deepEqual(savedLayout(JSON.stringify(swapped)), swapped)
  for (const value of [
    '',
    '{}',
    'null',
    JSON.stringify({ ...classic, launch: 'J' }),
    JSON.stringify({ ...mnb, strike: '<script>' }),
  ])
    assert.deepEqual(savedLayout(value), classic)
  for (const layout of [
    classic,
    mnb,
    swapped,
    rebind(swapped, 'strike', 'F'),
  ]) {
    const k = keyboard(layout)
    for (const [seq] of chains)
      for (const [i, input] of moveKeys(seq, 'keyboard', 0, layout).entries()) {
        const parts = input.split(' + ')
        if (parts.length > 1) k.down('ShiftLeft')
        assert.equal(k.down('Key' + parts.at(-1)), buttons[seq[i]])
        k.reset()
      }
  }
})
