import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Arena, dist, integrate } from '../src/sim.js'
import {
  banditHealth,
  heroes,
  buttons,
  routes,
  moveByCode,
  contactTime,
} from '../src/fighters.js'
import { encode, decode } from '../src/wire.js'
const players = [
  { name: 'One', k: 0 },
  { name: 'Two', k: 1 },
]
for (const fill of [true, false])
  test('two humans with bot fill ' + fill, () => {
    const game = new Arena(players, 'royale', 11, fill),
      replica = new Arena(players, 'royale', 11, fill)
    assert.equal(game.actors.filter((a) => !a.hench).length, fill ? 10 : 2)
    assert.equal(game.actors.filter((a) => a.hench).length, 15)
    const prev = new Map()
    for (let i = 0; i < 300; i++) {
      game.step([{ mask: 17, yaw: 0 }])
      if (i % 3 === 2) {
        decode(encode(game, 0, prev).slice().buffer, replica, 0)
        assert.ok(dist(game.actors[0], replica.actors[0]) < 0.09)
      }
    }
  })
test('bandits can join a human without becoming win contenders', () => {
  const g = new Arena(players, 'royale', 4, false)
  g.step([{ mask: buttons.Use, yaw: 0 }])
  assert.equal(g.actors[2].owner, -1)
  assert.equal(g.actors[2].hp, 52)
  g.hurt(g.actors[0], g.actors[2], 42)
  assert.equal(g.actors[2].hp, 10)
  g.use(g.actors[0])
  assert.equal(g.actors[2].owner, -1)
  g.hurt(g.actors[0], g.actors[2], 10)
  g.step([{ mask: 0, tap: buttons.Use, yaw: 0 }])
  assert.equal(g.actors[2].owner, 0)
  g.actors[1].hp = 0
  g.step()
  assert.ok(g.done)
  assert.equal(g.winner, 0)
})

import { floor, battery, torch } from '../src/island.js'
test('every player can recruit at spawn in a 10-player room', () => {
  const roster = Array.from({ length: 10 }, (_, i) => ({
    name: 'P' + i,
    k: i % 4,
  }))
  const g = new Arena(roster, 'royale', 99, false)
  for (let i = 0; i < 10; i++)
    g.hurt(g.actors[i], g.actors[i + 10], banditHealth)
  g.step(roster.map((_, i) => ({ mask: buttons.Use, yaw: g.actors[i].yaw })))
  for (const p of g.actors.slice(0, 10))
    assert.ok(g.actors.some((a) => a.hench && a.owner === p.id))
})
test('a personal KO reserves the recruit, including across the network, without a crew cap', () => {
  const g = new Arena(players, 'royale', 12, false),
    other = new Arena(players, 'royale', 12, false),
    last = new Map()
  const [me, rival, first] = g.actors
  const use = { mask: 0, tap: buttons.Use, yaw: 0 }
  const near = { x: me.x, y: me.y, z: me.z }
  Object.assign(rival, near)
  g.hurt(me, first, banditHealth - 1)
  g.step([use, use])
  assert.equal(first.owner, -1)
  g.hurt(me, first, 1)
  g.step([null, use])
  decode(encode(g, 1, last), other, 1)
  assert.equal(other.actors[2].downBy, 0)
  assert.equal(first.owner, -1)
  for (const b of g.actors.slice(2)) {
    Object.assign(b, near)
    if (b.hp) g.hurt(me, b, 99)
    g.step([use])
    assert.equal(b.owner, 0)
    assert.equal(b.hp, banditHealth)
    assert.equal(b.downBy, -1)
  }
  decode(encode(g, 1, last), other, 1)
  assert.equal(other.actors.filter((b) => b.owner === 0).length, 15)
  g.hurt(rival, me, 200)
  assert.ok(!g.actors.some((b) => b.owner === 0 || b.downBy === 0))
})
test('crew and ring KOs never earn a bandit and eliminated henchmen cannot fight', () => {
  const g = new Arena(players, 'royale', 22, false)
  const [me, , crew, enemy, neutral] = g.actors
  crew.owner = me.id
  g.hurt(crew, enemy, 99)
  g.hurt(neutral, neutral, 99)
  g.step([{ mask: buttons.Use, yaw: 0 }])
  for (const q of [enemy, neutral]) {
    assert.equal(q.hp, 0)
    assert.equal(q.downBy, -1)
    assert.equal(q.owner, -1)
  }
})

import { resolveContacts, prepare } from '../src/combat.js'
import { trigger } from '../src/discovery.js'

const duel = (k = 0, j = 0) => {
  const g = new Arena(
    [
      { name: 'One', k },
      { name: 'Two', k: j },
    ],
    'royale',
    421,
    false,
  )
  g.actors.length = 2
  const [a, b] = g.actors
  Object.assign(b, { x: a.x, z: a.z - 1.3, y: a.y, yaw: Math.PI })
  return g
}
const tap = (bit, mask = 0, yaw = 0) => ({
  mask,
  tap: bit,
  release: bit & ~mask,
  yaw,
})
const wait = (g, n) => {
  for (let i = 0; i < n; i++) g.step()
}
const ready = (g) => {
  for (let i = 0; i < 24 && g.actors[0].lock; i++) g.step()
}
const press = (g, bit, mask = 0, yaw = 0) => {
  ready(g)
  g.step([tap(bit, mask, yaw)])
  const p = g.actors[0]
  assert.ok(p.attack, 'new press starts a move')
  wait(g, p.attack.when - g.tick)
}
test('each of the 144 routes is reachable with its advertised precondition, contact and result', () => {
  for (let k = 0; k < 4; k++) {
    const book = routes(k)
    assert.equal(book.length, 36)
    assert.equal(new Set(book.map((m) => m.name)).size, 36)
    for (const move of book) {
      const g = duel(k),
        [a, b] = g.actors
      const code = move.code,
        group = code[0]
      for (const part of code.replace(/^[agtcw]/, '').replace('d', '')) {
        if (part === 'J') {
          prepare(g, a, tap(buttons.Shift))
          assert.ok(a.pursuit)
          continue
        }
        if (!a.combo) {
          if (group === 'a') a.ground = false
          if (group === 't') {
            a.ground = false
            a.gliding = k === 3
            if (k !== 3) a.rope = { x: a.x, y: a.y + 10, z: a.z, len: 10 }
          }
          if (group === 'w') a.climbing = true
          if (group === 'c') {
            a.counterUntil = 20
            a.counterTarget = b.id
          }
        }
        const down = group === 'g' && (!a.combo || code === 'gNdN')
        const before = b.hp
        const moveInput = tap(buttons[part], down ? buttons.S : 0)
        prepare(g, a, moveInput)
        assert.ok(a.attack, heroes[k].name + ' ' + code + ' ' + part)
        const next = a.attack
        assert.equal(
          next.when - g.tick,
          Math.round(contactTime(a.action, a.combo, k) * 30),
        )
        while (g.tick < next.when) {
          assert.equal(b.hp, before)
          g.tick++
          prepare(g, a, { mask: 0, yaw: 0 })
          resolveContacts(g)
        }
        assert.equal(b.hp, before - next.move.damage, code)
        while (a.lock) {
          g.tick++
          prepare(g, a, { mask: 0, yaw: 0 })
        }
      }
      assert.equal(a.combo, code)
      assert.equal(moveByCode(k, code), move)
    }
  }
})
test('all sixteen pairings take damage only at the visual contact tick, with no forced pursuit', () => {
  for (let k = 0; k < 4; k++)
    for (let j = 0; j < 4; j++) {
      const g = duel(k, j),
        [a, b] = g.actors
      g.step([tap(buttons.M)])
      const t = a.attack.when
      while (g.tick < t) {
        assert.equal(b.hp, 200)
        g.step()
      }
      assert.equal(b.hp, 194)
      assert.ok(dist(a, b) < 0.75)
      press(g, buttons.N)
      assert.ok(a.ground && b.vy > 0)
      g.step([tap(buttons.Shift)])
      assert.ok(a.vy > 0 && a.pursuit)
      press(g, buttons.M)
      assert.equal(a.combo, 'MNJM')
      assert.ok(dist(a, b) > 0.45, 'avoid overlapping during pursuit')
      press(g, buttons.N)
      assert.equal(a.combo, 'MNJMN')
      assert.ok(b.vy < 0)
    }
})
test('unboosted equal fighters survive seven full sequences and fall on the eighth', () => {
  for (let k = 0; k < 4; k++) {
    const g = duel(k, k),
      [a, b] = g.actors
    const spot = { x: a.x, z: a.z, y: a.y }
    for (let i = 1; i <= 8; i++) {
      Object.assign(a, spot, { vx: 0, vz: 0 })
      Object.assign(b, spot, { z: spot.z - 1.6, vx: 0, vz: 0 })
      for (let n = 0; n < 3; n++) press(g, buttons.M)
      assert.equal(b.hp, 200 - 25 * i, 'fighter ' + k + ' sequence ' + i)
      assert.equal(g.done, i === 8)
      wait(g, 30)
    }
    assert.equal(g.winner, 0)
  }
})
test('fresh presses buffer once and held attacks never repeat', () => {
  const g = duel(),
    [a, b] = g.actors
  for (let i = 0; i < 38; i++) g.step([{ mask: buttons.M, yaw: 0 }])
  assert.equal(b.hp, 194)
  g.step([tap(buttons.M)])
  g.step([tap(buttons.M)])
  wait(g, 20)
  assert.equal(a.serial, 3)
  assert.equal(b.hp, 181)
})
test('lost contact clears a queued follow-up and a crossing bandit cannot steal target', () => {
  const g = duel(),
    [p, q] = g.actors
  g.step([tap(buttons.M)])
  g.step([tap(buttons.N)])
  q.x += 9
  wait(g, 10)
  assert.equal(q.hp, 200)
  assert.equal(p.serial, 1)
  Object.assign(q, { x: p.x, z: p.z - 1, y: p.y, vy: 0, ground: true })
  press(g, buttons.M)
  const r = { ...q, id: 2, hench: true, bot: false, z: p.z - 0.4 }
  g.actors.push(r)
  press(g, buttons.M)
  assert.equal(p.focus, q.id)
  assert.equal(r.hp, 194)
  assert.equal(q.hp, 187)
})
test('grip branches, heading captured at press, expiration and interrupt release', () => {
  for (const end of ['attack', 'throw', 'drop', 'hit']) {
    const g = duel(),
      [p, q] = g.actors
    press(g, buttons.N, buttons.S)
    assert.equal(p.grip, 1)
    assert.equal(q.grippedBy, 0)
    if (end === 'attack') press(g, buttons.M)
    if (end === 'throw') {
      press(g, buttons.N, 0, Math.PI / 2)
      assert.ok(q.vx > 10)
    }
    if (end === 'drop') wait(g, 21)
    if (end === 'hit') g.hurt(q, p, 200)
    assert.equal(p.grip, -1)
    assert.equal(q.grippedBy, -1)
  }
})
test('timed dodge opens a fresh counter in either order without auto retaliation', () => {
  for (const i of [0, 1]) {
    const g = duel(),
      a = g.actors[i],
      b = g.actors[1 - i]
    const order = []
    order[i] = tap(buttons.M, 0, a.yaw)
    g.step(order)
    wait(g, a.attack.when - g.tick - 2)
    const def = []
    def[b.id] = tap(buttons.B, 0, b.yaw)
    g.step(def)
    wait(g, 1)
    assert.equal(a.hp, 200)
    assert.equal(b.hp, 200)
    assert.ok(b.counterUntil > g.tick)
    def[b.id] = tap(buttons.M, 0, b.yaw)
    g.step(def)
    assert.equal(b.combo, 'cM')
    wait(g, 4)
    assert.ok(a.hp < 200)
  }
})
test('Guard equals or exceeds damage protects traversal, overflow always interrupts', () => {
  for (const kind of ['rope', 'gliding', 'ledge', 'climbing'])
    for (const uses of [8, 6, 5]) {
      const g = duel(),
        [a, b] = g.actors
      b.item = 2
      trigger(g, b)
      b.uses = uses
      prepare(g, a, tap(buttons.M))
      b[kind] =
        kind === 'rope' || kind === 'ledge'
          ? { x: b.x, y: b.y + 4, z: b.z }
          : true
      g.tick = a.attack.when
      resolveContacts(g)
      assert.equal(b.hp, uses >= 6 ? 200 : 199)
      assert.equal(!!b[kind], uses >= 6)
      assert.equal(b.stun > 0, uses < 6)
    }
})
test('committed simultaneous attacks end in a draw and a shield can leave one survivor', () => {
  for (const shield of [false, true]) {
    const g = duel(),
      [a, b] = g.actors
    a.hp = b.hp = 1
    if (shield) {
      b.item = 2
      trigger(g, b)
    }
    g.step([tap(buttons.M), tap(buttons.M, 0, Math.PI)])
    wait(g, 10)
    assert.ok(g.done)
    assert.equal(g.draw, !shield)
    if (!shield) assert.equal(a.place, b.place)
    assert.equal(g.winner, shield ? 1 : -1)
  }
})
test('the old cutoff cannot award a win, and a closed ring harms fighters at its center', () => {
  const g = duel()
  g.tick = 236 * 30
  g.step()
  assert.equal(g.done, false)
  for (const p of g.actors) Object.assign(p, g.finish, { y: 240, hp: 1 })
  g.tick = 270 * 30 - 1
  g.step()
  assert.equal(g.ring.r, 0)
  assert.ok(g.draw)
})
test('seeded full matches have identical outcomes and freeze on completion', () => {
  const run = () => {
    const g = new Arena([], 'royale', 37)
    while (!g.done && g.tick < 8500) g.step()
    assert.ok(g.done)
    const t = g.tick
    g.step()
    assert.equal(g.tick, t)
    return [t, g.winner, g.actors.map((p) => [p.x, p.y, p.z, p.hp, p.damage])]
  }
  assert.deepEqual(run(), run())
})
test('harbor travel resets motion and keeps the discovery through a round trip', () => {
  const g = duel(),
    [a] = g.actors
  Object.assign(a, battery)
  for (const target of [torch, battery]) {
    g.step([tap(buttons.Use)])
    wait(g, 181)
    assert.ok(dist(a, target) < 5 && a.flame)
  }
})
test('crew strikes cannot restart a shared stun deadline and one buffered cast survives the deadline tick', () => {
  for (const defender of [0, 1]) {
    const g = duel()
    const q = g.actors[defender],
      p = g.actors[1 - defender]
    const [at] = g.actors
    const origin = { x: at.x, z: at.z, y: at.y }
    Object.assign(q, origin, { yaw: 0 })
    Object.assign(p, origin, { z: origin.z - 1, yaw: Math.PI })
    const hit = (owner) => {
      const move = moveByCode(0, 'M')
      owner.attack = {
        move,
        target: q.id,
        when: g.tick + 1,
        heading: Math.PI,
        serial: 1,
        reach: move.reach,
      }
      owner.combo = move.code
      owner.window = 0.8
    }
    const crew = [2, 3].map((id) => ({
      ...p,
      id,
      owner: p.id,
      hench: true,
      bot: false,
    }))
    g.actors.push(...crew)
    hit(p)
    g.step()
    const deadline = q.stunCap
    assert.equal(deadline, g.tick + 20)
    const initialHp = q.hp
    while (g.tick < deadline) {
      const orders = []
      if (g.tick >= 3) orders[q.id] = { mask: buttons.Space, yaw: 0 }
      if (g.tick % 4 === 0) hit(crew[(g.tick / 4) % 2])
      g.step(orders)
      if (g.tick < deadline) {
        assert.equal(q.stunCap, deadline)
        assert.equal(q.casts, 0)
      }
    }
    assert.ok(q.hp < initialHp)
    assert.equal(q.stun, 0)
    assert.equal(q.casts, 0)
    assert.equal(q.travelTicks, 1)
    for (let i = 0; i < 4; i++) {
      const orders = []
      orders[q.id] = { mask: buttons.Space, yaw: 0 }
      g.step(orders)
    }
    assert.equal(q.casts, 1)
    assert.ok(q.rope)
    wait(g, 5)
    assert.equal(q.casts, 1)
  }
})
test('an early pursuit is conditional on a real launch and a missed swing never refires', () => {
  for (const miss of [true, false]) {
    const g = duel(),
      [p, q] = g.actors
    press(g, buttons.M)
    ready(g)
    g.step([tap(buttons.N)])
    wait(g, 2)
    g.step([tap(buttons.Shift)])
    if (miss) q.z -= 12
    wait(g, 4)
    assert.equal(p.pursuit, !miss)
    assert.equal(p.ground, miss)
  }
})

import { focusedOpponent } from '../src/combat.js'
test('a buffered strike will not jump to a different target without new steering', () => {
  for (const redirect of [false, true]) {
    const g = duel(),
      [p, q] = g.actors
    press(g, buttons.M)
    assert.equal(focusedOpponent(g, p), q)
    const r = { ...q, id: 2, x: p.x + 1.4, y: p.y, z: p.z, bot: false }
    g.actors.push(r)
    g.step([tap(buttons.M, redirect ? buttons.D : 0)])
    assert.ok(p.queued)
    q.z -= 20
    assert.equal(focusedOpponent(g, p), null)
    wait(g, 9)
    assert.equal(r.hp, redirect ? 187 : 194)
    assert.equal(p.serial, redirect ? 2 : 1)
    assert.equal(focusedOpponent(g, p), redirect ? r : null)
    r.hp = 0
    assert.equal(focusedOpponent(g, p), null)
  }
})

test('simultaneous attacks spend Guard against launch before light damage in either join order', () => {
  for (const reversed of [true, false]) {
    const g = duel(),
      [p, q] = g.actors
    const r = { ...p, id: 2, x: p.x + 0.6, name: 'Third' }
    g.actors.push(r)
    const [launcher, jab] = reversed ? [r, p] : [p, r]
    Object.assign(q, { boost: 2, uses: 5 })
    for (const [a, code] of [
      [launcher, 'MN'],
      [jab, 'M'],
    ]) {
      const move = moveByCode(a.k, code)
      a.combo = code
      a.attack = {
        move,
        when: g.tick,
        serial: ++a.serial,
        reach: move.reach,
        target: q.id,
      }
    }
    resolveContacts(g)
    assert.equal(q.hp, 194)
    assert.equal(q.vy, 0)
    assert.equal(q.ground, true)
    assert.equal(q.boost, 0)
    assert.equal(launcher.confirmed, false)
    assert.equal(jab.confirmed, true)
  }
})
