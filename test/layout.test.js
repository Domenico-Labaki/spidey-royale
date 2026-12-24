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
test('both direction sets steer, climb and dive identically, including simultaneous aliases', () => {
  const k = keyboard()
  for (const [letter, arrow] of [
    ['W', 'Up'],
    ['S', 'Down'],
    ['A', 'Left'],
    ['D', 'Right'],
  ]) {
    k.down('Key' + letter)
    k.down('Arrow' + arrow)
    k.up('Key' + letter)
    assert.equal(k.mask(), buttons[letter])
    k.up('Arrow' + arrow)
    assert.equal(k.mask(), 0)
  }
  k.down('ArrowUp')
  k.down('ShiftLeft')
  assert.equal(k.mask(), buttons.W | buttons.Climb)
  k.mask(true)
  k.up('ArrowUp')
  assert.equal(k.up('ShiftLeft'), 0)
  for (const order of [
    ['ArrowDown', 'ShiftLeft'],
    ['ShiftRight', 'ArrowDown'],
  ]) {
    for (const code of order) k.down(code)
    assert.equal(k.mask(), buttons.Ctrl)
    for (const code of order) assert.equal(k.up(code), 0)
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
