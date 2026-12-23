import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/anton/latin-400.css'
import './style.css'
import { view } from './view.js'
import { heroes, chains, buttons, moveDescription } from './fighters.js'
import { Arena, canRecruit, integrate, dist } from './sim.js'
import { syncJobs, powers, marks, tracked, jobKinds } from './discovery.js'
import { controls, decode } from './wire.js'
import { floor, battery, torch, liberty, clamp, district } from './island.js'
const $ = (id) => document.getElementById(id),
  draw = view($('world'), $('effects'))
let hero = heroes[Number(localStorage.hero)] ? Number(localStorage.hero) : 0
function selectHero(n) {
  hero = (n + heroes.length) % heroes.length
  localStorage.hero = hero
  $('fighter').textContent = heroes[hero].name
  $('role').textContent = heroes[hero].role
  document
    .querySelectorAll('.dots i')
    .forEach((e, i) => e.classList.toggle('active', i === hero))
}
selectHero(hero)
$('prev').onclick = () => selectHero(hero - 1)
$('next').onclick = () => selectHero(hero + 1)
$('name').value =
  localStorage.callsign || 'Rookie' + Math.floor(100 + Math.random() * 900)
$('loading').hidden = true
import { atlas } from './atlas.js'
import { sound, toggle, muted, enable, wind } from './sound.js'
const dialog = $('dialog'),
  content = $('content')
const api =
  import.meta.env.VITE_ARENA ||
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:8787'
    : 'https://spidey-royale.onrender.com')
let mode = 'quick',
  socket = null,
  game = null,
  id = 0,
  net = false,
  inLobby = false,
  modal = '',
  over = false,
  input = 0,
  tap = 0,
  yaw = 0,
  pitch = 0,
  mx = 0,
  toastEnd = 0,
  noticeTimer,
  shots = 0,
  endAt = 0
let padMask = 0,
  usingPad = false,
  watch = -1,
  eliminatedAt = 0,
  chargeReady = false,
  previousPad = 0
const arrows = new Set()
const primary = matchMedia('(pointer:coarse)')
const watched = () => game.actors[watch >= 0 ? watch : id]
function cycleFighter(dir = 1) {
  const alive = game.actors.filter((a) => a.hp > 0 && !a.hench)
  if (!alive.length) return
  const current = alive.findIndex((a) => a.id === watch)
  const next =
    alive[current < 0 ? 0 : (current + dir + alive.length) % alive.length]
  watch = next.id
  yaw = next.yaw
  pitch = 0.16
  resetKeys()
}
function spectate() {
  if (watch >= 0 && watched()?.hp) return
  if (!eliminatedAt) eliminatedAt = game.t
  cycleFighter()
  if (watch >= 0) {
    sound('ko')
    toast('Eliminated • #' + game.actors[id].place)
  }
}
function promptFor(key, controller) {
  return usingPad ? controller : key
}

const name = () => ($('name').value.trim() || 'Rookie').slice(0, 16)
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const keys = (s) =>
  s
    .split('')
    .map(
      (k) =>
        '<kbd>' +
        promptFor(k, { Z: 'X', X: 'Y', C: 'LB', Q: '↑' }[k] || k) +
        '</kbd>',
    )
    .join('')
function notice(text) {
  $('notice').textContent = text
  $('notice').hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 4500)
}
function setSound() {
  $('sound').style.opacity = muted ? 0.4 : 1
  $('sound').title = muted ? 'Enable sound' : 'Mute sound'
}
setSound()
$('sound').onclick = () => {
  toggle()
  setSound()
}
$('full').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.()
$('name').onchange = () => (localStorage.callsign = name())
$('fill').checked = localStorage.fill !== 'off'
$('fill').onchange = () =>
  (localStorage.fill = $('fill').checked ? 'on' : 'off')
$('roam').onchange = () => changeMode('solo')
function changeMode(m) {
  mode = m
  for (const el of document.querySelectorAll('[data-mode]'))
    el.classList.toggle('active', el.dataset.mode === m)
  $('soloRow').hidden = m !== 'solo'
  $('fillrow').hidden = m === 'solo'
  $('join').hidden = m !== 'private'
  $('play').textContent =
    m === 'quick'
      ? 'Find match'
      : m === 'private'
        ? 'Create room'
        : $('roam').checked
          ? 'Free roam'
          : 'Practice match'
}
for (const b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => changeMode(b.dataset.mode)
function resetKeys() {
  input = tap = padMask = 0
  arrows.clear()
  if ($('stick')) $('stick').firstElementChild.style.transform = ''
  wind()
}
function unlock() {
  if (document.pointerLockElement) document.exitPointerLock()
}
function lock() {
  if (
    !usingPad &&
    matchMedia('(pointer:fine)').matches &&
    !document.pointerLockElement
  )
    $('world')
      .requestPointerLock?.()
      ?.catch(() => {
        lockFailed = true
      })
}
function popup(type, html, wide = false) {
  modal = type
  unlock()
  resetKeys()
  dialog.classList.toggle('wide', wide)
  content.innerHTML = html
  if (!dialog.open) dialog.showModal()
}
function dismiss() {
  if (inLobby || over) {
    home()
    return
  }
  modal = ''
  dialog.close()
  if (game) lock()
}
dialog.oncancel = (e) => {
  e.preventDefault()
  dismiss()
}
dialog.querySelector('.close').onclick = dismiss
function moves(n = hero) {
  const h = heroes[n]
  popup(
    'moves',
    '<h2>Move list</h2><div class="tabs">' +
      heroes
        .map(
          (f, i) =>
            '<button data-tab="' +
            i +
            '" class="' +
            (i === n ? 'active' : '') +
            '">' +
            f.name +
            '</button>',
        )
        .join('') +
      '</div><h3>' +
      keys('Q') +
      ' &nbsp; ' +
      h.skill +
      '</h3><p>' +
      h.desc +
      ' Land hits to charge. All moves are unlocked.</p>' +
      chains
        .map(
          ([s, d], i) =>
            '<div class="row"><span>' +
            keys(s) +
            '</span><b>' +
            h.names[i] +
            '</b><span>' +
            moveDescription(n, s) +
            ' · ' +
            Math.round(d * h.power) +
            ' DMG</span></div>',
        )
        .join('') +
      '<p>Press each key in order. Keep less than 0.9 seconds between strikes. Damage shown is for the final strike.</p>',
    true,
  )
  for (const b of content.querySelectorAll('[data-tab]'))
    b.onclick = () => moves(+b.dataset.tab)
}
function help() {
  const items = [
    ['WASD', 'Move relative to the camera'],
    ['Mouse / arrows', 'Look around. Click the city to capture the mouse.'],
    [
      'Space / right click',
      'Swing from a roof, then release for lift. Green Goblin pilots his glider instead.',
    ],
    ['Shift', 'Jump or air dash. Run into walls to climb.'],
    ['V', 'Dive to build speed'],
    ['Z / left click', 'Strike and chase an enemy'],
    ['X', 'Launch into aerial combat'],
    ['C', moveDescription(hero, 'C')],
    ['F', 'Dodge just before a hit to stagger your attacker and earn charge'],
    ['Q', 'Use a fully charged signature'],
    ['E', 'Defeat a bandit yourself, then recruit within 15 m. No crew limit.'],
    ['R', 'Use your collected power. Carry one at a time.'],
    ['T', 'Switch the tracked objective. Tap its name on touch screens.'],
    ['M / Tab', 'Open the island map'],
    ['B / Esc', 'Move list / menu'],
    ['1 / 2', 'Previous or next fighter while spectating'],
  ]
  popup(
    'help',
    '<h2>Controls</h2><p>Be the last fighter standing. Stay inside the closing ring. Defeat enemies to recover health. For a first flight, try Solo with Free roam enabled.</p>' +
      items
        .map(
          ([k, v]) =>
            '<div class="row"><b>' + k + '</b><span>' + v + '</span></div>',
        )
        .join('') +
      '<h3>City activities</h3><p>Pass two teal gates and reach the shared finish. Search for pulsing rooftop cases or follow the signal after 35 seconds. Take down the three stronghold guards to open the locker. Strike the airborne courier when no rival is in reach, then catch the parcel before someone else does.</p><p>Move close to collect. Use your charge before collecting another.</p>' +
      powers
        .slice(1)
        .map(
          (p) =>
            '<div class="row"><b style="color:' +
            p.color +
            '">' +
            p.name +
            '</b><span>' +
            p.info +
            ' · ' +
            p.seconds +
            's</span></div>',
        )
        .join('') +
      '<p>Touch controls use the left stick to move and dragging on the city to look. Tap the map to expand it.</p><h3>Controller</h3><p>Left stick to move. Right stick to look. Hold RT to swing or glide, LT to dive. A jumps, B dodges, X strikes, Y launches. LB uses your ranged move, RB recruits, and D-pad up triggers your signature. D-pad down uses your power and D-pad right changes objectives. View opens the map and Menu pauses. At the title screen, use the bumpers to select a fighter, D-pad left or right to change modes and Y to toggle bots or free roam. Press A to play. Use the bumpers to switch fighters while spectating.</p>',
    true,
  )
}
async function records() {
  popup('records', '<h2>Leaderboard</h2><p>Checking match records…</p>')
  try {
    const rows = await fetch(api + '/leaders', {
      signal: AbortSignal.timeout(75000),
    }).then((r) => r.json())
    if (modal !== 'records') return
    content.innerHTML =
      '<h2>Leaderboard</h2><p>Online victories and eliminations. Your guest identity stays in this browser.</p>' +
      (rows?.length
        ? rows
            .map(
              (r, i) =>
                '<div class="row"><b>' +
                (i + 1) +
                '. ' +
                esc(r.name) +
                '</b><span>' +
                r.wins +
                ' wins · ' +
                r.kills +
                ' KOs · ' +
                r.played +
                ' played</span></div>',
            )
            .join('')
        : rows
          ? '<h3>No matches recorded yet</h3>'
          : '<p>Records unavailable.</p>')
  } catch {
    if (modal === 'records')
      content.innerHTML =
        '<h2>Leaderboard</h2><p>Records are temporarily unavailable.</p>'
  }
}
function pause() {
  if (!game || over) return
  popup(
    'pause',
    '<h2>' +
      (watch >= 0 ? 'Spectating' : net ? 'In match' : 'Paused') +
      '</h2>' +
      (net
        ? '<p>The online match continues while this menu is open.</p>'
        : '') +
      '<button class="cta" id="resume">Resume</button><button class="extra" data-go="moves">Move list</button><button class="extra" data-go="help">Controls</button><button class="extra" id="audio">' +
      (muted ? 'Enable' : 'Mute') +
      ' sound</button><button class="extra" id="quit">Leave city</button>',
  )
  $('quit').onclick = home
  $('resume').onclick = dismiss
  $('audio').onclick = () => {
    toggle()
    setSound()
    $('audio').textContent = (muted ? 'Enable' : 'Mute') + ' sound'
  }
}
function showMap() {
  if (!game || over) return
  popup(
    'map',
    '<h2>Manhattan <button id="zoomMap">Zoom in ＋</button></h2><canvas id="atlas" width="1050" height="1050"></canvas><div class="row"><b>● Bandit</b><span style="color:#5effca">● Crew</span><span style="color:#ff8585">● Rival</span><span>▲ ' +
      (watch >= 0 ? 'Watching' : 'You') +
      '</span></div>',
    true,
  )
  content.insertAdjacentHTML(
    'beforeend',
    '<div class="cityKey"><span style="color:#4cf7e4">◎ Race</span><span style="color:#ff9553">◆ Stronghold</span><span style="color:#da98ff">◆ Courier</span><span style="color:#faf198">◆ Signal</span><button id="mapGoal"></button></div>',
  )
  const redraw = () => atlas($('atlas'), game, watched(), yaw, true)
  function zoom(level) {
    const canvas = $('atlas')
    canvas.detail = level
    $('zoomMap').textContent = level ? 'Full map −' : 'Zoom in ＋'
    redraw()
  }
  $('zoomMap').onclick = () => zoom(!$('atlas').detail)
  $('atlas').onclick = $('zoomMap').onclick
  $('atlas').onwheel = (e) => {
    e.preventDefault()
    zoom(e.deltaY < 0)
  }
  $('mapGoal').onclick = () => {
    switchGoal()
    redraw()
  }
  updateTracker()
  atlas($('atlas'), game, watched(), yaw, true)
  if (game.mode === 'roam') {
    const stops = [
      ['Uptown', -174, -1156],
      ['Midtown', -59.5, 133],
      ['Downtown', 80, 1164],
      ['The Battery', -12, 1293],
    ]
    content.insertAdjacentHTML(
      'beforeend',
      '<div class="tabs">' +
        stops
          .map(
            ([place], i) =>
              '<button data-stop="' + i + '">' + place + '</button>',
          )
          .join('') +
        '</div>',
    )
    for (const el of content.querySelectorAll('[data-stop]'))
      el.onclick = () => {
        const [, x, z] = stops[+el.dataset.stop]
        Object.assign(game.actors[id], {
          x,
          z,
          y: floor(x, z) + 3,
          vx: 0,
          vy: 0,
          vz: 0,
          rope: null,
          trip: 0,
        })
        yaw = +el.dataset.stop === 3 ? 2.79 : 0
        pitch = 0.05
        dismiss()
      }
  }
}
$('pause').onclick = pause
$('mini').onclick = showMap
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  enable()
  sound('click')
  if (b.dataset.go) ({ moves, help, records })[b.dataset.go]()
})
function home() {
  shots++
  watch = -1
  const ws = socket
  socket = null
  ws?.close()
  game = null
  inLobby = false
  over = false
  modal = ''
  net = false
  resetKeys()
  unlock()
  $('home').hidden = false
  $('hud').hidden = true
  dialog.close()
  $('effects').getContext('2d').clearRect(0, 0, innerWidth, innerHeight)
}
function play(g, i = 0, online = false) {
  game = g
  id = i
  net = online
  inLobby = false
  over = false
  endAt = 0
  modal = ''
  dialog.close()
  $('home').hidden = true
  $('hud').hidden = false
  $('notice').hidden = true
  $('toast').textContent = ''
  $('damage').style.opacity = 0
  watch = -1
  eliminatedAt = 0
  chargeReady = false
  radarAt = 0
  lastInput = 0
  const a = g.actors[id]
  yaw = a.yaw
  pitch = 0.12
  accum = 0
  resetKeys()
  $('who').textContent = heroes[a.k].name
  document.activeElement?.blur()
  if (!online) lock()
  $('touch').querySelector('[data-key=Space]').textContent =
    a.k === 3 ? 'Glide' : 'Swing'
  if (g.mode !== 'roam') toast('Last fighter standing wins')
  sound('join')
}
function finish(winner) {
  if (over || !game) return
  const me = game.actors[id],
    won = winner === id
  over = true
  if (won) sound('win')
  popup(
    'end',
    '<h3>' +
      (won
        ? 'Last fighter standing'
        : winner < 0
          ? 'Out of the fight'
          : esc(game.actors[winner].name) + ' won the match') +
      '</h3><h2>' +
      (won ? 'Victory' : me.place ? 'Finished #' + me.place : 'Eliminated') +
      '</h2><div class="row"><span>Knockouts</span><b>' +
      me.kills +
      '</b></div><div class="row"><span>Damage dealt</span><b>' +
      me.damage +
      '</b></div><div class="row"><span>Time survived</span><b>' +
      Math.round(eliminatedAt || game.t) +
      's</b></div><button class="cta" id="again">' +
      (mode === 'private' ? 'Main menu' : 'Play again') +
      '</button>' +
      (mode !== 'private'
        ? '<button class="extra" id="back">Main menu</button>'
        : '') +
      '',
  )
  $('again').onclick = () => {
    home()
    if (mode !== 'private') $('play').click()
  }
  if ($('back')) $('back').onclick = home
}
function lobby(m) {
  inLobby = true
  const codes = m.quick ? 'Quick play' : 'Room ' + m.code
  popup(
    'lobby',
    '<h3>' +
      m.names.length +
      ' / 10 players</h3><h2>' +
      codes +
      '</h2><p>' +
      (m.names.length < 2
        ? 'Online matches need two people, even with bots.'
        : m.quick
          ? 'Starting in ' + m.startIn + 's'
          : 'The host can start the match.') +
      '</p>' +
      m.names
        .map(
          (n, i) =>
            '<div class="row"><span>' +
            esc(n) +
            '</span><b>' +
            (i === 0 ? 'HOST' : 'READY') +
            '</b></div>',
        )
        .join('') +
      '<p>' +
      (m.host && !m.quick
        ? '<label class="switch"><input type="checkbox" id="lobbyFill" ' +
          (m.fill ? 'checked' : '') +
          '><i></i>Fill with bots</label>'
        : m.fill
          ? 'Bots will fill empty places.'
          : 'Human competitors only.') +
      '</p>' +
      (!m.quick
        ? '<button class="extra" id="share">Copy invite link</button>'
        : '') +
      (m.host && !m.quick
        ? '<button class="cta" id="launch" ' +
          (m.names.length < 2 ? 'disabled' : '') +
          '>Start match</button>'
        : '') +
      (m.quick && m.names.length < 2
        ? '<button class="cta" id="practice">Leave and practice with bots</button>'
        : '') +
      '<button class="extra" id="leave">Leave room</button>',
  )
  if ($('practice'))
    $('practice').onclick = () => {
      home()
      $('roam').checked = false
      changeMode('solo')
      $('play').click()
    }
  if ($('launch')) $('launch').onclick = () => socket.send('{"type":"launch"}')
  if ($('lobbyFill'))
    $('lobbyFill').onchange = (e) =>
      socket.send(JSON.stringify({ type: 'fill', fill: e.target.checked }))
  if ($('share'))
    $('share').onclick = async (e) => {
      const button = e.currentTarget
      try {
        await navigator.clipboard.writeText(
          location.origin + location.pathname + '?room=' + m.code,
        )
        button.textContent = 'Invite copied'
      } catch {
        button.textContent = 'Room code ' + m.code
      }
    }
  $('leave').onclick = home
}
async function connect(type, code) {
  inLobby = true
  localStorage.callsign = name()
  popup(
    'connect',
    '<h2>Connecting</h2><p>Waking the city server. The first connection after a break can take about a minute.</p><button class="extra" id="cancel">Cancel</button>',
  )
  $('cancel').onclick = home
  const token = ++shots
  const problem = (msg) => {
    if (token !== shots) return
    home()
    popup(
      'error',
      '<h2>Couldn’t connect</h2><p>' +
        esc(msg) +
        '</p><button class="cta" id="retry">Try again</button><button class="extra" id="offline">Play solo</button>',
    )
    $('retry').onclick = () => {
      if (type === 'join') join(code)
      else connect(type)
    }
    $('offline').onclick = () => {
      dismiss()
      changeMode('solo')
      $('play').click()
    }
  }
  const started = Date.now()
  while (inLobby && token === shots) {
    try {
      const r = await fetch(api + '/health', {
        signal: AbortSignal.timeout(20000),
        cache: 'no-store',
      })
      if (r.ok && (await r.json()).ok) break
    } catch {
      /* Free instances may return a platform error while starting. */
    }
    if (Date.now() - started > 85000) {
      problem(
        'The city server did not respond. Try again or play a solo match.',
      )
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
  if (!inLobby || token !== shots) return
  openSocket(0)
  function openSocket(attempt) {
    const ws = (socket = new WebSocket(api.replace(/^http/, 'ws') + '/play'))
    let joined = false
    const timeout = setTimeout(() => {
      if (ws === socket && !joined) ws.close()
    }, 14000)
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => {
      if (ws !== socket) return
      if (!/^[a-f0-9-]{36}$/i.test(localStorage.guest || ''))
        localStorage.guest = crypto.randomUUID()
      ws.send(
        JSON.stringify({
          type,
          name: name(),
          k: hero,
          guest: localStorage.guest,
          fill: $('fill').checked,
          code,
        }),
      )
    }
    ws.onmessage = ({ data }) => {
      if (ws !== socket) return
      if (typeof data !== 'string') {
        if (!game) return
        const a = game.actors[id],
          before = !!a.rope
        decode(data, game, id)
        if (!before && a.rope) sound('swing')
        if (!a.hp && watch < 0) spectate()
        else if (watch >= 0 && !watched().hp) cycleFighter()
        return
      }
      const m = JSON.parse(data)
      if (m.type === 'lobby') {
        clearTimeout(timeout)
        joined = true
        lobby(m)
      }
      if (m.type === 'start')
        play(new Arena(m.users, 'royale', m.seed, m.fill), m.id, true)
      if (m.type === 'jobs' && game) syncJobs(game, m.data)
      if (m.type === 'events') events(m.events)
      if (m.type === 'end') finish(m.winner)
    }
    ws.onclose = (e) => {
      clearTimeout(timeout)
      if (ws !== socket || over) return
      if (!joined && !attempt && e.code !== 4000) {
        content.innerHTML =
          '<h2>Reconnecting</h2><p>Retrying the city server…</p>'
        setTimeout(() => {
          if (ws === socket && token === shots) openSocket(1)
        }, 1200)
        return
      }
      if (game) {
        home()
        notice('Connection lost. This match cannot be resumed.')
        return
      }
      problem(e.reason || 'The connection closed. Please try again.')
    }
  }
}
$('play').onclick = () => {
  enable()
  localStorage.callsign = name()
  if (mode === 'solo') {
    play(
      new Arena(
        [{ name: name(), k: hero }],
        $('roam').checked ? 'roam' : 'royale',
        Math.floor(Math.random() * 1e8),
      ),
    )
    return
  }
  connect(mode === 'private' ? 'create' : 'quick')
}
function join(code = '') {
  changeMode('private')
  popup(
    'join',
    '<h2>Join room</h2><form id="joinForm"><input type="text" required autocomplete="off" placeholder="Room code" id="code" value="' +
      esc(code) +
      '" pattern="[A-Za-z2-9]{5}" maxlength="5"><button class="cta">Join</button></form>',
  )
  if (code) {
    $('joinForm').insertAdjacentHTML(
      'afterbegin',
      '<p>Your callsign</p><input type="text" maxlength="16" id="friendName" value="' +
        esc(name()) +
        '"><div class="tabs">' +
        heroes
          .map(
            (h, i) =>
              '<button type="button" data-pick="' +
              i +
              '" class="' +
              (i === hero ? 'active' : '') +
              '">' +
              h.name +
              '</button>',
          )
          .join('') +
        '</div><p>Room code</p>',
    )
    const picks = content.querySelectorAll('[data-pick]')
    for (const el of picks)
      el.onclick = () => {
        selectHero(+el.dataset.pick)
        for (const b of picks) b.classList.toggle('active', b === el)
      }
  }
  $('joinForm').onsubmit = (e) => {
    if ($('friendName')) $('name').value = $('friendName').value
    e.preventDefault()
    connect('join', $('code').value.toUpperCase())
  }
  ;($('friendName') || $('code')).focus()
}
$('join').onclick = () =>
  join(invite && /^[A-Z2-9]{5}$/.test(invite) ? invite : '')
const invite = new URLSearchParams(location.search).get('room')
if (invite && /^[A-Z2-9]{5}$/.test(invite)) {
  history.replaceState(null, '', location.pathname)
  join(invite)
}
function toast(s) {
  $('toast').textContent = s
  toastEnd = performance.now() + 1200
}
function events(list) {
  for (const e of list) {
    const a = game.actors[e.a],
      b = game.actors[e.b]
    if (!a || !b) continue
    if (e.type === 'hit' && (e.a === id || e.b === id)) {
      draw.burst(b, a.k)
      sound('hit')
    }
    if (e.type === 'flare') {
      game.flare = game.t + 6
      if (e.a !== id && dist(a, game.actors[id]) < 240)
        toast('Stronghold raided')
    }
    if (e.a !== id) continue
    if (e.type === 'find') {
      toast(e.label + '  ·  ' + powers[e.value].name)
      sound('join')
    }
    if (e.type === 'gate') {
      sound('counter')
      toast(e.value === 2 ? 'Head to the finish' : 'Gate 1 / 2')
      game.tracking = 'race'
    }
    if (e.type === 'parcel') {
      toast('Catch the parcel')
      sound('bomb')
    }
    if (e.type === 'boost') {
      toast(e.label)
      sound('power')
    }
    if (e.type === 'combo') {
      const index = chains.findIndex((m) => m[0] === e.label)
      if (index >= 0) toast(heroes[a.k].names[index] + '  ' + e.label)
    }
    if (e.type === 'bomb') {
      draw.burst(b, a.k, true)
      sound('bomb')
    }
    if (e.type === 'counter') {
      sound('counter')
      toast('Perfect dodge')
    }
    if (e.type === 'ferry') {
      yaw = e.value > 0 ? -2.68 : 0.46
      pitch = 0.13
      sound('dash')
      toast('Liberty Express')
    }
    if (e.type === 'flame') {
      draw.burst(a, 3, true)
      sound('win')
      toast('✦')
    }
    if (e.type === 'join') {
      sound('join')
      toast('Bandit recruited')
    }
    if (e.type === 'power') {
      draw.burst(a, a.k, true)
      sound('power')
      toast(e.label)
    }
    if (e.type === 'ko') {
      sound('ko')
      toast(e.a === e.b ? 'Out of bounds' : b.name + '  KO')
    }
  }
}
function set(bit, down) {
  if (down && watch >= 0) {
    if (bit === 64) cycleFighter(1)
    if (bit === 128) cycleFighter(-1)
    return
  }
  if (down && bit === 1024 && game?.actors[id].energy < 100) {
    toast('Charge with hits')
    return
  }
  if (down) {
    if (!(input & bit)) {
      tap |= bit
      if (bit === 32) sound('dash')
    }
    input |= bit
  } else input &= ~bit
}
const codeMap = {
  KeyW: 1,
  KeyS: 2,
  KeyA: 4,
  KeyD: 8,
  Space: 16,
  ShiftLeft: 32,
  ShiftRight: 32,
  KeyZ: 64,
  KeyX: 128,
  KeyC: 256,
  KeyR: 8192,
  KeyE: 512,
  KeyQ: 1024,
  KeyF: 2048,
  KeyV: 4096,
}
addEventListener('keydown', (e) => {
  usingPad = false
  if (e.target.tagName === 'INPUT' && e.target.type === 'text') return
  if (!game) {
    if (dialog.open || e.target.tagName === 'INPUT') return
    if (e.code === 'ArrowLeft') selectHero(hero - 1)
    if (e.code === 'ArrowRight') selectHero(hero + 1)
    return
  }
  if (e.code === 'Escape' && !dialog.open) {
    e.preventDefault()
    pause()
    return
  }
  if (e.code === 'KeyM' || (e.code === 'Tab' && (!modal || modal === 'map'))) {
    e.preventDefault()
    if (e.repeat) return
    if (modal === 'map') dismiss()
    else if (!modal) showMap()
    return
  }
  if (e.code === 'KeyT' && !e.repeat && (!modal || modal === 'map')) {
    switchGoal()
    return
  }
  if (e.code === 'KeyB' && !e.repeat) {
    if (modal === 'moves') dismiss()
    else if (!modal) moves()
    return
  }
  if (modal) return
  if (watch >= 0 && !e.repeat && (e.code === 'Digit1' || e.code === 'Digit2'))
    cycleFighter(e.code === 'Digit1' ? -1 : 1)
  if (e.code.startsWith('Arrow')) {
    arrows.add(e.code)
    e.preventDefault()
  }
  if (codeMap[e.code]) {
    e.preventDefault()
    if (!e.repeat) set(codeMap[e.code], true)
  }
})
addEventListener('keyup', (e) => {
  if (codeMap[e.code]) set(codeMap[e.code], false)
  arrows.delete(e.code)
})
addEventListener('blur', () => {
  resetKeys()
  arrows.clear()
  if (!net && game && !modal) pause()
})
const world = $('world')
let touch = null,
  lockFailed = false
document.addEventListener('pointerlockerror', () => {
  lockFailed = true
})
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === world) lockFailed = false
  else if (game && !modal && !over && !usingPad) pause()
})
let lookX = 0,
  lookY = 0
world.onpointercancel = (e) => {
  if (touch === e.pointerId) touch = null
}
world.oncontextmenu = (e) => e.preventDefault()
world.onpointerdown = (e) => {
  usingPad = false
  if (!game || modal) return
  if (e.pointerType === 'touch') {
    touch = e.pointerId
    lookX = e.clientX
    lookY = e.clientY
    world.setPointerCapture(e.pointerId)
    return
  }
  if (
    !document.pointerLockElement &&
    e.button === 0 &&
    world.requestPointerLock &&
    !lockFailed
  ) {
    lock()
    return
  }
  lock()
  set(e.button === 2 ? 16 : 64, true)
}
addEventListener('pointerup', (e) => {
  if (e.pointerType === 'touch') {
    if (touch === e.pointerId) touch = null
    return
  }
  set(e.button === 2 ? 16 : 64, false)
})
addEventListener('pointermove', (e) => {
  mx = e.clientX / innerWidth - 0.5
  if (
    !game ||
    modal ||
    (!document.pointerLockElement && !(e.buttons || touch === e.pointerId))
  )
    return
  if (e.pointerType === 'touch' && touch !== e.pointerId) return
  const finger = e.pointerType === 'touch'
  const scale = finger ? 0.007 : 0.0031
  yaw += (finger ? e.clientX - lookX : e.movementX) * scale
  pitch = clamp(
    pitch + (finger ? e.clientY - lookY : e.movementY) * scale,
    -0.89,
    1,
  )
  if (finger) {
    lookX = e.clientX
    lookY = e.clientY
  }
})
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    usingPad = false
    b.setPointerCapture(e.pointerId)
    set(buttons[b.dataset.key], true)
  }
  b.onpointercancel = b.onpointerup = () => set(buttons[b.dataset.key], false)
}
const stick = $('stick')
stick.onpointerdown = (e) => {
  stick.setPointerCapture(e.pointerId)
  stick.onpointermove(e)
}
stick.onpointermove = (e) => {
  if (!stick.hasPointerCapture(e.pointerId)) return
  const r = stick.getBoundingClientRect(),
    x = clamp(e.clientX - r.x - 53, -37, 37),
    z = clamp(e.clientY - r.y - 53, -37, 37)
  stick.firstElementChild.style.transform = 'translate(' + x + 'px,' + z + 'px)'
  set(1, z < -11)
  set(2, z > 11)
  set(4, x < -11)
  set(8, x > 11)
}
stick.onpointerup = stick.onpointercancel = () => {
  input &= ~15
  stick.firstElementChild.style.transform = ''
}
function switchGoal() {
  if (!game || over) return
  const items = marks(game, watched())
  const current = tracked(game, watched(), items)?.kind || game.tracking
  for (let n = 1; n <= jobKinds.length; n++) {
    const k = jobKinds[(jobKinds.indexOf(current) + n) % jobKinds.length]
    if (items.some((m) => m.kind === k)) {
      game.tracking = k
      break
    }
  }
  radarAt = 0
  const goal = tracked(game, watched(), items)
  if (goal) toast(goal.label)
  updateTracker()
  if (modal === 'map') atlas($('atlas'), game, watched(), yaw, true)
}
function updateTracker() {
  const p = watched(),
    items = marks(game, p),
    goal = tracked(game, p, items)
  const title = {
    race: 'Rooftop race',
    fort: 'Stronghold',
    drone: 'Courier',
    signal: 'Signal cache',
    cache: 'Cache',
  }
  const b = $('track')
  b.hidden = !goal
  if (goal) {
    b.textContent =
      promptFor(primary.matches ? '›' : 'T', '→') + '  ·  ' + title[goal.kind]
    b.style.color = goal.color
  }
  if ($('mapGoal'))
    $('mapGoal').textContent = goal
      ? 'Track  ·  ' + title[goal.kind] + '   ›'
      : 'No active routes'
}
$('track').onclick = switchGoal
$('powerSlot').onpointerdown = () => {
  if (!modal && game && watch < 0) tap |= 8192
}
function hud(now) {
  const a = watched(),
    h = heroes[a.k],
    roaming = game.mode === 'roam',
    r = game.ring
  $('who').textContent = h.name
  updateTracker()
  const slot = $('powerSlot'),
    boost = powers[a.item || a.boost]
  slot.hidden = !boost
  if (boost) {
    slot.style.color = boost.color
    slot.textContent =
      (a.item ? promptFor(primary.matches ? 'Tap' : 'R', '↓') + '  ·  ' : '') +
      boost.name +
      (a.boost
        ? '  ' + Math.max(0, Math.ceil((a.until - game.tick) / 30)) + 's'
        : '') +
      (a.uses ? '   ×' + a.uses : '')
  }
  const watching = watch >= 0
  $('charge').parentElement.hidden = watching
  $('hp').textContent = a.hp + ' / ' + h.hp
  $('life').style.width = (a.hp / h.hp) * 100 + '%'
  $('charge').style.width = a.energy + '%'
  $('ability').textContent = watching
    ? 'Watching ' + a.name
    : promptFor('Q', '↑') +
      '  ' +
      h.skill +
      (a.energy >= 100 ? '  READY' : '  ' + a.energy + '%')
  const crew = game.actors.filter((b) => b.owner === a.id && b.hp).length
  $('alive').textContent = roaming
    ? 'Free roam'
    : game.actors.filter((b) => !b.hench && b.hp).length + ' alive'
  $('count').textContent = watching
    ? 'Spectating'
    : roaming
      ? Math.round(Math.hypot(a.vx, a.vz) * 3.6) + ' KM/H'
      : a.kills + ' KO  ·  ' + crew + ' crew'
  $('zone').textContent = roaming
    ? 'Altitude  ' + Math.round(a.y) + ' M'
    : game.t < 30
      ? 'Ring closes in ' + Math.ceil(30 - game.t) + 's'
      : 'Ring  ' + Math.round(r.r) + ' m'
  $('danger').textContent =
    !roaming && Math.hypot(a.x - r.x, a.z - r.z) > r.r
      ? 'Outside the ring   •   Return now'
      : ''
  $('damage').style.opacity = a.hit > 0 ? 0.85 : 0
  $('district').textContent =
    district(a.x, a.z) +
    (primary.matches && !usingPad
      ? ''
      : '   [ ' + promptFor('M', 'View') + ' ]')
  if (now > toastEnd) $('toast').textContent = ''
  const touch = primary.matches && !usingPad
  const hint = $('hint')
  hint.style.display = touch ? 'block' : ''
  hint.style.bottom = touch ? 'auto' : ''
  hint.style.top = touch ? '24%' : ''
  hint.style.fontSize = touch ? '14px' : ''
  const act = promptFor('E', 'RB'),
    fly = promptFor(touch ? (a.k === 3 ? 'Glide' : 'Swing') : 'Space', 'RT')
  if (!watching && a.energy >= 100 && !chargeReady) {
    sound('counter')
    toast(h.skill + ' ready')
  }
  chargeReady = a.energy >= 100
  if (watching)
    hint.textContent =
      'Watching ' +
      a.name +
      '   •   ' +
      promptFor(touch ? 'Z / X' : '1 / 2', 'LB / RB') +
      ' switch'
  else if (a.trip || a.onFerry) hint.textContent = 'Liberty Express'
  else if (dist(a, battery) < 12)
    hint.textContent = act + '   •   Ride the Liberty Express'
  else if (dist(a, liberty) < 12 || dist(a, torch) < 8)
    hint.textContent = act + '   •   Return to the Battery'
  else if (game.actors.some((q) => canRecruit(a, q)))
    hint.textContent = act + '   •   Recruit defeated bandit'
  else if (a.item)
    hint.textContent =
      promptFor(primary.matches ? 'Tap power' : 'R', '↓') +
      '   ' +
      powers[a.item].info
  else if (
    game.tracking === 'drone' &&
    !game.jobs.drop &&
    game.tick >= game.jobs.delivery
  )
    hint.textContent =
      promptFor('C', 'LB') + '   Hit the courier, then catch the parcel'
  else if (game.tracking === 'fort' && game.tick >= game.jobs.raid)
    hint.textContent = 'Defeat the guards and reach the locker'
  else if (a.wall) hint.textContent = 'Move forward to climb'
  else if (
    !usingPad &&
    !touch &&
    document.pointerLockElement === null &&
    world.requestPointerLock &&
    !lockFailed
  )
    hint.textContent = 'Click the city to control the camera'
  else if (game.t < 8 && !roaming && !crew)
    hint.textContent =
      'Defeat a bandit, then ' +
      act +
      ' to recruit   •   ' +
      fly +
      '   ' +
      (a.k === 3 ? 'Glide' : 'Swing')
  else if (game.t < 12)
    hint.textContent =
      'Hold ' +
      fly +
      ' to ' +
      (a.k === 3 ? 'glide' : 'swing') +
      '   •   ' +
      promptFor(touch ? 'Dash' : 'Shift', 'A') +
      ' to dash'
  else if (!roaming && game.t < 19)
    hint.textContent =
      promptFor('X Z Z X', 'Y X X Y') + '   •   Launch, chase and slam'
  else if (a.flame) hint.textContent = promptFor('C', 'LB') + '   ✦'
  else if (a.energy >= 100)
    hint.textContent = promptFor('Q', '↑') + '   ' + h.skill + ' ready'
  else hint.textContent = ''
  wind(Math.hypot(a.vx, a.vy, a.vz))
  atlas($('radar'), game, a, yaw, false)
  if (modal === 'map') atlas($('atlas'), game, a, yaw, true)
}
let last = 0,
  accum = 0,
  lastInput = 0,
  radarAt = 0
function loop(now) {
  const dt = clamp((now - last) / 1000, 0, 0.12)
  last = now
  readPad(dt)
  if (!game) {
    if (!usingPad && $('footerText').textContent.startsWith('LB'))
      $('footerText').textContent = 'SWING   •   STRIKE   •   SURVIVE'
    draw.menu(hero, now / 1000, dt, mx)
  } else if (!over && (!modal || net)) {
    const a = game.actors[id]
    yaw +=
      dt *
      ((arrows.has('ArrowRight') ? 1 : 0) - (arrows.has('ArrowLeft') ? 1 : 0)) *
      2.5
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))
    pitch = clamp(
      pitch +
        dt *
          ((arrows.has('ArrowDown') ? 1 : 0) -
            (arrows.has('ArrowUp') ? 1 : 0)) *
          1.5,
      -0.89,
      1,
    )
    const controlsNow = { mask: input | padMask, tap, yaw }
    if (
      net &&
      socket?.readyState === 1 &&
      socket.bufferedAmount < 2400 &&
      (now - lastInput >= (a.hp ? 48 : 500) || (tap && now - lastInput >= 25))
    ) {
      socket.send(controls(controlsNow))
      tap = 0
      lastInput = now
    }
    accum += dt
    while (accum >= 1 / 30) {
      accum -= 1 / 30
      const prev = !!a.rope
      if (net) {
        if (a.hp && !a.onFerry) integrate(a, controlsNow)
        for (const other of game.actors)
          if (other !== a) {
            other.anim = Math.max(0, other.anim - 1 / 30)
            other.hit = Math.max(0, other.hit - 1 / 30)
          }
      } else if (!game.done && a.hp) {
        game.step([controlsNow])
        events(game.events)
        tap = 0
        if (!a.hp || game.done) endAt = now + 850
      }
      controlsNow.tap = 0
      if (a.rope && !prev) sound('swing')
    }
    draw.game(game, watch >= 0 ? watch : id, yaw, pitch, now / 1000, dt)
    if (now >= radarAt) {
      hud(now)
      radarAt = now + 65
    }
    if (endAt && now > endAt) finish(game.winner)
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

// Standard Gamepad API mapping. Keep controller state independent of held keys.
function readPad(dt) {
  let pad
  try {
    pad = Array.from(navigator.getGamepads?.() || []).find(
      (p) => p?.mapping === 'standard',
    )
  } catch {
    return
  }
  if (!pad) {
    previousPad = padMask = 0
    usingPad = false
    return
  }
  const axis = (i) => {
    const v = pad.axes[i] || 0
    return Math.sign(v) * Math.max(0, (Math.abs(v) - 0.17) / 0.83)
  }
  const held = pad.buttons.reduce(
    (m, b, i) => (b.pressed ? m | (1 << i) : m),
    0,
  )
  const edge = held & ~previousPad
  previousPad = held
  if (edge || axis(0) || axis(1) || axis(2) || axis(3)) usingPad = true
  if (edge) enable()
  if (!usingPad) {
    padMask = 0
    return
  }
  if (!game && !modal && !$('footerText').textContent.startsWith('LB'))
    $('footerText').textContent =
      'LB / RB   Fighter    •    D-PAD   Mode    •    A   Play'
  if (modal) {
    if (axis(3)) dialog.scrollTop += axis(3) * dt * 620
    if (edge & (2 | 512) || (modal === 'map' && edge & 256)) {
      dismiss()
      return
    }
    const buttons = [
      ...dialog.querySelectorAll('button:not(:disabled),input'),
    ].filter((e) => e.offsetWidth)
    if (edge & (4096 | 8192 | 16384 | 32768)) {
      const step = edge & (4096 | 16384) ? -1 : 1
      buttons[
        (buttons.indexOf(document.activeElement) + step + buttons.length) %
          buttons.length
      ]?.focus()
    }
    if (edge & 1)
      (
        buttons.find(
          (b) => b === document.activeElement && !b.classList.contains('close'),
        ) ||
        dialog.querySelector('.cta') ||
        dialog.querySelector('.close')
      )?.click()
    return
  }
  if (!game) {
    if (edge & (16 | 32)) selectHero(hero + (edge & 16 ? -1 : 1))
    if (edge & (16384 | 32768)) {
      const options = ['quick', 'private', 'solo']
      changeMode(options[(options.indexOf(mode) + (edge & 16384 ? 2 : 1)) % 3])
    }
    if (edge & 8) $(mode === 'solo' ? 'roam' : 'fill').click()
    if (edge & 4) help()
    if (edge & 1) $('play').click()
    return
  }
  if (edge & 512) {
    pause()
    return
  }
  if (edge & 256) {
    showMap()
    return
  }
  yaw += axis(2) * dt * 3.5
  pitch = clamp(pitch + axis(3) * dt * 2.45, -0.89, 1)
  if (watch >= 0) {
    if (edge & 48) cycleFighter(edge & 16 ? -1 : 1)
    return
  }
  const x = axis(0),
    y = axis(1)
  const direction =
    (y < -0.25 ? 1 : y > 0.25 ? 2 : 0) | (x < -0.25 ? 4 : x > 0.25 ? 8 : 0)
  if (edge & 32768) switchGoal()
  const mask = [
    32, 2048, 64, 128, 256, 512, 4096, 16, 0, 0, 0, 0, 1024, 8192,
  ].reduce((m, v, b) => (held & (1 << b) ? m | v : m), direction)
  const pressed = mask & ~padMask
  if (pressed & 32) sound('dash')
  tap |= pressed
  padMask = mask
}
