import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/anton/latin-400.css'
import './style.css'
import { view } from './view.js'
import { frameLimiter } from './frame-rate.js'
import {
  heroes,
  routes,
  moveByCode,
  followups,
  buttons,
  comboWindow,
} from './fighters.js'
import { Arena, interaction, integrate, dist } from './sim.js'
import { actions, presets, savedLayout, rebind, shortcuts } from './layout.js'
import { advanceCombat, combatState, focusedOpponent } from './combat.js'
import { initialMotion, liftTicks, zipCooldown } from './motion.js'
import {
  commandStream,
  keyboard,
  moveKeys,
  cameraKeys,
  inputCadence,
} from './controls.js'
import { syncJobs, powers, marks, tracked, jobKinds } from './discovery.js'
import { controls, decode, protocol, movementHistory } from './wire.js'
import { stops } from './regions.js'
import { readyDistrict } from './boroughs.js'
import { floor, clamp, district, externalLand } from './island.js'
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
$('loading').ready()
if (
  import.meta.env.PROD &&
  location.protocol !== 'file:' &&
  'serviceWorker' in navigator
) {
  // The first few district requests can precede the worker taking control.
  // Replay just those completed URLs from the HTTP cache on first install.
  if (!navigator.serviceWorker.controller && 'PerformanceObserver' in window) {
    const districtRoot = new URL('./nyc/', document.baseURI).href
    const early = new Set()
    const capture = (entries) => {
      for (const r of entries)
        if (
          r.name.startsWith(districtRoot) &&
          !r.workerStart &&
          !early.has(r.name)
        ) {
          early.add(r.name)
          if (navigator.serviceWorker.controller) warm(r.name)
        }
    }
    const warm = (url) =>
      fetch(url, { cache: 'force-cache', priority: 'low' }).catch(() => {})
    const observer = new PerformanceObserver((list) =>
      capture(list.getEntries()),
    )
    observer.observe({ entryTypes: ['resource'] })
    capture(performance.getEntriesByType('resource'))
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        early.forEach(warm)
        setTimeout(() => observer.disconnect(), 90000)
      },
      { once: true },
    )
  }
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .catch(() => {
      // Play normally on storage-restricted browsers.
    })
}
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
  previousPad = 0
let layout = savedLayout(localStorage.srKeyboard),
  keysHeld = keyboard(layout),
  binds = shortcuts(layout)
let interactModifier = ''
const lookKeys = cameraKeys()
const commands = commandStream()
const heldMask = () => input | padMask | keysHeld.mask()
const change = (tap, release = 0) =>
  commands.change(tap, release, heldMask(), yaw, pitch)
let lastEvent = -1
const prediction = movementHistory()
let sendInput = inputCadence()
let manualUntil = 0
function resetCamera() {
  manualUntil = 0
}
const footerText = $('footerText').textContent
const primary = matchMedia('(pointer:coarse)')
const watched = () => game.actors[watch >= 0 ? watch : id]
function cycleFighter(dir = 1) {
  const alive = game.actors.filter((a) => a.hp > 0 && !a.hench)
  if (!alive.length) return
  const current = alive.findIndex((a) => a.id === watch)
  const next =
    alive[current < 0 ? 0 : (current + dir + alive.length) % alive.length]
  watch = next.id
  if (net && socket?.readyState === 1)
    socket.send(JSON.stringify({ type: 'watch', id: watch }))
  yaw = next.yaw
  pitch = 0.16
  resetCamera()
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
function sequence(s, n = hero) {
  return moveKeys(
    s,
    usingPad ? 'pad' : primary.matches ? 'touch' : 'keyboard',
    n,
    layout,
  )
}
const keys = (s, n) =>
  sequence(s, n)
    .map((k) => '<kbd>' + k + '</kbd>')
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
  input = padMask = 0
  commands.reset()
  lookKeys.reset()
  keysHeld.reset()
  interactModifier = ''
  if ($('stick')) $('stick').firstElementChild.style.transform = ''
  wind()
}
function popup(type, html, wide = false) {
  modal = type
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
      '</div><p>' +
      h.desc +
      '</p><p>All 36 routes unlocked. Press once per action. Each row shows damage for the last hit. Jump after a confirmed launch to pursue. Time a dodge against an incoming hit to open a counter.</p>' +
      routes(n)
        .map(
          (m, i, list) =>
            (m.category !== list[i - 1]?.category
              ? '<h3>' + m.category + '</h3>'
              : '') +
            '<div class="row moveRow"><span>' +
            keys(m.code, n) +
            '</span><b>' +
            m.name +
            '</b><span>' +
            m.description +
            ' · ' +
            m.damage +
            ' DMG</span></div>',
        )
        .join(''),
    true,
  )
  for (const b of content.querySelectorAll('[data-tab]'))
    b.onclick = () => moves(+b.dataset.tab)
}
let editing = ''
function applyLayout(next, focusSelector) {
  layout = next
  localStorage.srKeyboard = JSON.stringify(layout)
  keysHeld = keyboard(layout)
  binds = shortcuts(layout)
  help()
  content.querySelector(focusSelector)?.focus({ preventScroll: true })
}
function captureKey(e) {
  if (!editing || modal !== 'help') return false
  if (e.code === 'Tab') {
    help()
    return true
  }
  e.preventDefault()
  if (e.repeat) return true
  const key = e.code.replace(/^Key/, '')
  const next = rebind(layout, editing, key)
  if (e.code === 'Escape') help()
  else if (next) applyLayout(next, '[data-bind="' + editing + '"]')
  else
    $('keyNote').textContent =
      'Use a letter other than W, A, S or D. Esc cancels.'
  return true
}
function help() {
  editing = ''
  const selected = Object.keys(presets).find((p) =>
    Object.keys(actions).every((a) => layout[a] === presets[p][a]),
  )
  const { strike: j, launch: k, mobility, utility } = layout
  const items = [
    ['WASD', 'Move independently of the camera. S steers backward.'],
    ['Arrow keys', 'Turn and tilt the camera. You can also drag the view.'],
    [
      'Hold Space',
      'Aim, then hold to swing or glide. Release to let go. A dot marks the target and a diamond confirms attachment. The ring on a roof predicts landing. Steer into the edge to pull up automatically.',
    ],
    [
      'Space × 2',
      'Double-tap to slow to a stop between two anchors. Hold the second press to stay balanced. On the glider, double-tap for air brakes. While falling, tap Space once for a bomb lift.',
    ],
    ['Shift', 'Jump or kick off a wall. Hold for a higher jump.'],
    [
      'Shift + Space',
      'Launch low and fast. Aim with WASD on foot or in the air. Tap both keys together, or press Shift while swinging.',
    ],
    [
      mobility,
      'Hold to sprint on foot, climb at a wall, dive while falling or boost during a swing or glide. Press again when you change activities.',
    ],
    [
      j + ' / ' + k,
      'Strike or use Technique. Tap ' +
        j +
        ' then ' +
        k +
        ' to launch, Shift to pursue, then ' +
        j +
        ' and ' +
        k +
        ' to slam.',
    ],
    [
      layout.dodge,
      'Dodge just before impact, then strike or use Technique to counter.',
    ],
    [
      'S + ' + k,
      'Grab a nearby rival. Strike, aim and press Technique to throw, or repeat the grab input to slam.',
    ],
    [utility, 'Tap for the map. Hold for the shortcuts below.'],
    [binds.use, 'Interact or recruit. You can also tap Ctrl or ⌘ alone.'],
    [binds.power, 'Activate your collected power.'],
    [binds.moves, 'View your fighter’s unlocked moves.'],
    [binds.track, 'Track the next city activity.'],
  ]
  popup(
    'help',
    `<h2>Controls</h2>
    <div class="tabs layouts" aria-label="Keyboard layout">
      <button data-preset="classic" class="${selected === 'classic' ? 'active' : ''}" aria-pressed="${selected === 'classic'}">Classic · J K L</button>
      <button data-preset="mnb" class="${selected === 'mnb' ? 'active' : ''}" aria-pressed="${selected === 'mnb'}">M N B</button>
    </div>
    <div class="bindingGrid">${Object.entries(actions)
      .map(
        ([a, title]) =>
          `<button data-bind="${a}">${title}<kbd>${layout[a]}</kbd></button>`,
      )
      .join('')}</div>
    <p id="keyNote" role="status">${selected ? '' : 'Custom layout · '}Choose a key to remap it. Assigned letters swap. Your shortcuts follow the new keys.</p>
    <h3>Playing</h3>` +
      items
        .map(
          ([k, v]) =>
            '<div class="row"><b>' + k + '</b><span>' + v + '</span></div>',
        )
        .join('') +
      `<p>Choose a fighter with ← → and a mode with ↑ ↓. Press Enter to play. Try Solo with Free roam, then open the map and press 1–8 to travel. In a match, stay inside the closing ring until one fighter remains. Use ${j} and ${k} to switch fighters when spectating. Dodge just before impact to counter. Approach within 15 m of a bandit you knocked out to recruit them.</p>` +
      '<h3>City activities</h3><p>Pass two teal gates and reach the shared finish. Search for pulsing rooftop cases or follow the signal after 35 seconds. Take down the three stronghold guards to open the locker. Strike the airborne courier when no rival is in reach, then catch the parcel before someone else does.</p><p>Move close to collect. Use your power before collecting another.</p>' +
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
      '<h3>Touch</h3><p>Move with the stick and drag the view to look. Hold Swing or Glide, then lift your finger to release. Double-tap Swing or Glide to brake. Press Jump with it to zip. Tap the power slot to activate a pickup.</p><h3>Controller</h3><p>Move and look with the sticks. Hold RT to swing or ride. Release RT to coast. Double-tap RT to brake. LB jumps, LB + RT zips, A climbs, LT dives and clicking the left stick boosts. X strikes, Y uses Technique and B dodges. RB interacts. D-pad down activates your power, left opens moves and right changes objectives. View opens the map and Menu pauses. In the lobby, use the bumpers to select a fighter, D-pad left or right to change modes, Y to toggle bots or free roam and A to start.</p>',
    true,
  )
  for (const button of content.querySelectorAll('[data-preset]'))
    button.onclick = () =>
      applyLayout(
        presets[button.dataset.preset],
        '[data-preset="' + button.dataset.preset + '"]',
      )
  for (const button of content.querySelectorAll('[data-bind]'))
    button.onclick = () => {
      content.querySelector('.listening')?.classList.remove('listening')
      editing = button.dataset.bind
      button.classList.add('listening')
      $('keyNote').textContent =
        'Press a letter for ' +
        actions[editing].toLowerCase() +
        '. Esc cancels.'
    }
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
    '<h2 class="mapTitle"><span id="mapTitle"></span><button id="cityMap"></button><button id="zoomMap">Zoom in ＋</button></h2><canvas id="atlas" width="1050" height="1050"></canvas><div class="mapLegend"><span style="color:#ffa1ae">◉ Player</span><span style="color:#ff827d">○ Bot</span><span style="color:#ffcf4e">• Bandit</span><span style="color:#32f4ca">• Crew</span><span style="color:#ff9051">• Guard</span><span>▲ ' +
      (watch >= 0 ? 'Watching' : 'You') +
      '</span></div>',
    true,
  )
  content.insertAdjacentHTML(
    'beforeend',
    '<div class="cityKey"><span style="color:#4cf7e4">◎ Race</span><span style="color:#ff9553">◆ Stronghold</span><span style="color:#da98ff">◆ Courier</span><span style="color:#faf198">◆ Signal</span><button id="mapGoal"></button></div>',
  )
  const canvas = $('atlas'),
    a = watched()
  const redraw = () => {
    $('mapTitle').textContent = canvas.detail
      ? 'Nearby'
      : canvas.city
        ? 'New York'
        : 'Manhattan'
    $('cityMap').textContent =
      canvas.city && !canvas.detail ? 'Manhattan' : 'All boroughs'
    atlas(canvas, game, watched(), yaw, true)
  }
  canvas.city =
    externalLand(a.x, a.z) || Math.abs(a.x) > 1600 || Math.abs(a.z + 600) > 2400
  $('cityMap').onclick = () => {
    canvas.city = canvas.detail || !canvas.city
    zoom(false)
  }

  function zoom(level) {
    canvas.detail = level
    $('zoomMap').textContent = level ? 'Zoom out −' : 'Zoom in ＋'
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
  redraw()
  if (game.mode === 'roam') {
    content.insertAdjacentHTML(
      'beforeend',
      '<div class="tabs travel" aria-label="Fast travel">' +
        stops
          .map(
            ([place], i) =>
              '<button data-stop="' +
              i +
              '"><span>' +
              (i + 1) +
              '</span> ' +
              place +
              '</button>',
          )
          .join('') +
        '</div>',
    )
    const travel = content.querySelectorAll('[data-stop]')
    for (const el of travel)
      el.onclick = async () => {
        const i = +el.dataset.stop,
          [place, x, z] = stops[i]
        const label = el.innerHTML
        for (const b of travel) b.disabled = true
        el.textContent = 'Loading…'
        try {
          const roof = i >= 4 ? await readyDistrict(x, z) : null
          if (modal !== 'map' || canvas !== $('atlas')) return
          if (i >= 4 && !roof) throw Error('No landing site')
          const tx = roof?.x ?? x,
            tz = roof?.z ?? z
          yaw = i === 3 ? 2.79 : 0
          pitch = 0.05
          Object.assign(game.actors[id], {
            ...initialMotion(),
            ...combatState(),
            held: 0,
            x: tx,
            z: tz,
            y: Math.max(roof?.h ?? 0, floor(tx, tz)) + (roof ? 6 : 3),
            vx: 0,
            vy: 0,
            vz: 0,
            air: 1,
            yaw,
            rope: null,
            trip: 0,
            onFerry: false,
            climbing: false,
            swimming: false,
            wall: false,
            ground: false,
            gliding: false,
          })
          resetCamera()
          dismiss()
        } catch {
          if (modal !== 'map' || canvas !== $('atlas')) return
          for (const b of travel) b.disabled = false
          el.innerHTML = label
          $('mapTitle').textContent = place + ' unavailable. Retry.'
        }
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

  radarAt = 0
  lastInput = 0
  prediction.reset()
  lastEvent = -1
  sendInput = inputCadence()
  const a = g.actors[id]
  yaw = a.yaw
  pitch = 0.12
  resetCamera()
  accum = 0
  resetKeys()
  $('who').textContent = heroes[a.k].name
  document.activeElement?.blur()
  $('touch').querySelector('[data-key=Space]').textContent =
    a.k === 3 ? 'Glide' : 'Swing'
  if (g.mode !== 'roam') toast('Last fighter standing wins')
  sound('join')
}
function finish(winner, draw = game?.draw) {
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
          ? draw
            ? 'Double knockout'
            : 'Out of the fight'
          : esc(game.actors[winner].name) + ' won the match') +
      '</h3><h2>' +
      (won
        ? 'Victory'
        : draw
          ? 'Draw'
          : me.place
            ? 'Finished #' + me.place
            : 'Eliminated') +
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
      if (r.ok) {
        const data = await r.json()
        if (data.ok && data.protocol === protocol) break
        if (data.ok && data.protocol < protocol) {
          problem(
            'The multiplayer server is updating. Retry shortly or play Solo.',
          )
          return
        }
        if (data.ok && data.protocol > protocol) {
          problem('The game has been updated. Refresh this page to join.')
          return
        }
      }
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
          protocol,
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
        const ack = decode(data, game, id)
        prediction.reconcile(a, ack)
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
      if (m.type === 'end') {
        if (m.places) game.actors[id].place = m.places[id]
        finish(m.winner, m.draw)
      }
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
    if (net && e.eventId != null) {
      if (e.eventId <= lastEvent) continue
      lastEvent = e.eventId
    }
    const a = game.actors[e.a],
      b = game.actors[e.b]
    if (!a || !b) continue
    if (e.type === 'hit' && (e.a === id || e.b === id)) {
      draw.burst(b, a.k, false, a)
      sound('hit')
    }
    if (e.type === 'block') {
      draw.shield(a)
      if (e.a === id) toast('Guard  ·  Absorbed')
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
    if (e.type === 'grip')
      toast(sequence('M')[0] + ' Strike   •   ' + sequence('N')[0] + ' Throw')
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
      resetCamera()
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
  const before = heldMask()
  if (down) input |= bit
  else input &= ~bit
  change(heldMask() & ~before, before & ~heldMask())
}
addEventListener('keydown', (e) => {
  usingPad = false
  // A solo modifier tap is a convenience. Never consume browser shortcuts
  // or fire a recruit when the player uses the OS app switcher.
  if (!e.repeat) interactModifier = ''
  if (e.altKey || e.metaKey || e.ctrlKey) {
    if (
      game &&
      !modal &&
      watch < 0 &&
      !e.repeat &&
      !e.altKey &&
      /^(Control|Meta)(Left|Right)$/.test(e.code)
    )
      interactModifier = e.code
    return
  }
  if (captureKey(e)) return
  if (e.target.tagName === 'INPUT' && e.target.type === 'text') {
    if (e.code === 'Enter' && !game && !dialog.open && !e.repeat)
      $('play').click()
    return
  }
  if (!game) {
    if (dialog.open || e.target.tagName === 'INPUT') return
    if (e.code.startsWith('Arrow')) e.preventDefault()
    if (e.code === 'ArrowLeft') selectHero(hero - 1)
    if (e.code === 'ArrowRight') selectHero(hero + 1)
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      const choices = ['quick', 'private', 'solo']
      changeMode(
        choices[(choices.indexOf(mode) + (e.code === 'ArrowUp' ? 2 : 1)) % 3],
      )
    }
    if (e.code === 'Enter' && !e.repeat && e.target.tagName !== 'BUTTON')
      $('play').click()
    return
  }
  if (e.code === 'Escape' && !dialog.open) {
    e.preventDefault()
    pause()
    return
  }
  if (modal === 'map' && e.code === 'Key' + binds.map) {
    e.preventDefault()
    if (!e.repeat) dismiss()
    return
  }
  if ((!modal || modal === 'moves') && e.code === 'Tab') {
    if (!modal) {
      e.preventDefault()
      if (!e.repeat) showMap()
    }
    return
  }
  if (modal === 'map' && e.code === 'Key' + layout.mobility) {
    e.preventDefault()
    if (!e.repeat) switchGoal()
    return
  }
  if (modal === 'map' && !e.repeat && /^Digit[1-8]$/.test(e.code)) {
    content
      .querySelector('[data-stop="' + (Number(e.code.slice(-1)) - 1) + '"]')
      ?.click()
    return
  }
  if (
    modal === 'moves' &&
    e.code === 'Key' + layout.dodge &&
    keysHeld.shortcutsHeld()
  ) {
    e.preventDefault()
    if (!e.repeat) {
      keysHeld.reset()
      dismiss()
    }
    return
  }
  if (modal === 'moves' && e.code === 'Key' + layout.utility) {
    e.preventDefault()
    if (!e.repeat) keysHeld.down(e.code)
    return
  }
  if (modal) return
  if (watch >= 0 && !e.repeat && (e.code === 'Digit1' || e.code === 'Digit2'))
    cycleFighter(e.code === 'Digit1' ? -1 : 1)
  if (e.code.startsWith('Arrow')) {
    e.preventDefault()
    if (!e.repeat) lookKeys.down(e.code)
    return
  }
  if (keysHeld.accepts(e.code)) {
    e.preventDefault()
    if (e.repeat) return
    const bit = keysHeld.down(e.code, watched())
    const ui = keysHeld.consumeUI()
    if (ui === 'moves') {
      moves()
      return
    }
    if (ui === 'track') {
      switchGoal()
      return
    }
    if (watch >= 0) {
      if (bit === 64 || bit === 128) cycleFighter(bit === 64 ? -1 : 1)
      return
    }
    change(bit)
  }
})
addEventListener('keyup', (e) => {
  if (e.code === interactModifier) {
    interactModifier = ''
    if (game && !modal && watch < 0) change(buttons.Use, buttons.Use)
  }
  lookKeys.up(e.code)
  const bit = keysHeld.up(e.code)
  const ui = keysHeld.consumeUI()
  if (game && !modal && ui === 'map') {
    showMap()
    return
  }
  if (bit && game && !modal && watch < 0) change(0, bit & ~heldMask())
})
addEventListener('blur', () => {
  resetKeys()
  if (!net && game && !modal) pause()
})
const world = $('world')
let touch = null,
  lookX = 0,
  lookY = 0
world.onpointercancel = world.onpointerup = (e) => {
  if (touch === e.pointerId) touch = null
}
world.onpointerdown = (e) => {
  if (!game || modal || e.button !== 0) return
  usingPad = false
  touch = e.pointerId
  lookX = e.clientX
  lookY = e.clientY
  world.setPointerCapture(e.pointerId)
}
addEventListener('pointermove', (e) => {
  mx = e.clientX / innerWidth - 0.5
  if (!game || modal || touch !== e.pointerId) return
  manualUntil = performance.now() + 1350
  yaw += (e.clientX - lookX) * 0.007
  pitch = clamp(pitch + (e.clientY - lookY) * 0.007, -0.89, 1)
  lookX = e.clientX
  lookY = e.clientY
})
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    usingPad = false
    b.setPointerCapture(e.pointerId)
    set(buttons[b.dataset.key], true)
  }
  b.onpointerup = () => set(buttons[b.dataset.key], false)
  b.onpointercancel = () => resetKeys()
  if (b.dataset.key === 'Shift') {
    let x = 0,
      y = 0
    b.addEventListener('pointerdown', (e) => {
      x = e.clientX
      y = e.clientY
    })
    b.onpointermove = (e) => {
      if (!b.hasPointerCapture(e.pointerId)) return
      yaw += (e.clientX - x) * 0.008
      pitch = clamp(pitch + (e.clientY - y) * 0.008, -0.89, 1)
      x = e.clientX
      y = e.clientY
    }
  }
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
      promptFor(
        primary.matches ? '›' : modal === 'map' ? layout.mobility : binds.track,
        '→',
      ) +
      '  ·  ' +
      title[goal.kind]
    b.style.color = goal.color
  }
  if ($('mapGoal'))
    $('mapGoal').textContent = goal
      ? 'Track  ·  ' + title[goal.kind] + '   ›'
      : 'No active routes'
}
$('track').onclick = switchGoal
$('powerSlot').onpointerdown = () => {
  if (!modal && game && watch < 0) change(buttons.R, buttons.R)
}
// Show only direct extensions of the current sequence, in the player's
// actual layout. The bar empties when the current combo expires.
function comboHud(a) {
  const panel = $('chain')
  const m = a.window > 0 && watch < 0 && a.hp ? moveByCode(a.k, a.combo) : null
  panel.hidden = !m
  if (!m) return
  const next = followups(a.k, a.combo).map((row) =>
    sequence(
      row.code.slice(a.combo.length).replace(a.pursuit ? /^J/ : /^$/, ''),
      a.k,
    ).join(' '),
  )
  $('technique').textContent = m.name
  $('entered').textContent = sequence(a.combo, a.k).join('  ·  ')
  $('followup').textContent = next.length
    ? 'Next   ' + next.join(' / ')
    : 'Finisher'
  panel.style.setProperty('--time', Math.min(1, a.window / comboWindow))
}
const lockNames = ['Swing', 'Grapple', 'Tendril']
function flightHud(a, watching) {
  const label = $('ability'),
    meter = $('charge')
  let progress
  if (watching) label.textContent = 'Watching ' + a.name
  else if (a.bombTicks) label.textContent = 'Bomb lift'
  else if (a.braking) label.textContent = a.k === 3 ? 'Air brake' : 'Twin brake'
  else if (a.zipPending) label.textContent = 'Zip  ·  Aiming'
  else if (a.zipTicks) label.textContent = 'Zip  ·  Launch'
  else if (a.miss > 0) label.textContent = 'No anchor'
  else if (a.castQueued) label.textContent = 'Recasting'
  else if (a.retractTicks)
    label.textContent = a.k === 3 ? 'Dismount' : 'Reeling in'
  else if (a.travelTicks)
    label.textContent = a.k === 3 ? 'Deploying' : 'Casting'
  else if (a.cd > 0) {
    label.textContent = 'Dodge recovery'
    progress = 1 - a.cd / 0.7
  } else if (a.gliding) {
    label.textContent = 'Lift  ·  ' + (a.lift / 30).toFixed(1) + ' s'
    progress = a.lift / liftTicks
  } else if (a.zipCooldown) {
    label.textContent = 'Zip ready in ' + (a.zipCooldown / 30).toFixed(1) + ' s'
    progress = 1 - a.zipCooldown / zipCooldown
  } else if (a.rope) label.textContent = lockNames[a.k] + '  ·  Locked'
  else label.textContent = ''
  meter.parentElement.hidden = progress === undefined
  if (progress !== undefined)
    meter.style.width = clamp(progress * 100, 0, 100) + '%'
}

function hud(now) {
  const a = watched(),
    h = heroes[a.k],
    roaming = game.mode === 'roam',
    r = game.ring
  $('who').textContent = h.name
  comboHud(a)
  updateTracker()
  const action = interaction(a, game.actors)
  const slot = $('powerSlot'),
    boost = powers[a.item || a.boost]
  slot.hidden = !boost
  if (boost) {
    slot.style.color = boost.color
    slot.textContent =
      (a.item
        ? promptFor(primary.matches ? 'Tap' : binds.power, '↓') + '  ·  '
        : '') +
      boost.name +
      (a.boost
        ? '  ' + Math.max(0, Math.ceil((a.until - game.tick) / 30)) + 's'
        : '') +
      (a.uses ? '   ×' + a.uses : '')
  }
  const watching = watch >= 0
  $('hp').textContent = a.hp + ' / ' + h.hp
  $('life').style.width = (a.hp / h.hp) * 100 + '%'
  flightHud(a, watching)
  const crew = game.actors.filter((b) => b.owner === a.id && b.hp).length
  $('alive').textContent = roaming
    ? 'Free roam'
    : game.actors.filter((b) => !b.hench && b.hp).length + ' alive'
  $('count').textContent = watching
    ? 'Spectating'
    : roaming
      ? Math.round(Math.hypot(a.vx, a.vy, a.vz) * 3.6) + ' KM/H'
      : a.kills + ' KO  ·  ' + crew + ' crew'
  $('zone').textContent = roaming
    ? a.swimming
      ? 'Swimming'
      : a.climbing
        ? 'Climbing  ' + Math.round(a.y) + ' M'
        : 'Altitude  ' + Math.round(a.y) + ' M'
    : game.t < 30
      ? 'Ring closes in ' + Math.ceil(30 - game.t) + 's'
      : 'Ring  ' + Math.round(r.r) + ' m'
  const outside = Math.hypot(a.x - r.x, a.z - r.z) - r.r
  const danger = $('danger')
  const storm = !roaming && (!r.r || outside > 0)
  $('zone').hidden = storm
  danger.hidden = !storm
  if (storm) {
    const bearing = Math.atan2(r.x - a.x, a.z - r.z) - yaw
    $('escapeDir').hidden = !r.r
    $('escapeDir').style.transform = 'rotate(' + bearing + 'rad)'
    $('escapeText').textContent = !r.r
      ? 'Storm  ·  Ring closed'
      : 'Storm  ·  Safety ' + Math.ceil(outside) + ' m'
  }
  $('damage').style.opacity = a.hit > 0 ? 0.85 : 0
  $('district').textContent =
    district(a.x, a.z) +
    (primary.matches && !usingPad
      ? ''
      : '   [ ' + promptFor(binds.map, 'View') + ' ]')
  if (now > toastEnd) $('toast').textContent = ''
  const touch = primary.matches && !usingPad
  const hint = $('hint')
  hint.style.display = touch ? 'block' : ''
  hint.style.bottom = touch ? 'auto' : ''
  hint.style.top = touch ? '24%' : ''
  hint.style.fontSize = touch ? '14px' : ''
  const act = promptFor(touch ? 'Use' : binds.use, 'RB'),
    fly = promptFor(touch ? (a.k === 3 ? 'Glide' : 'Swing') : 'Space', 'RT'),
    jump = promptFor(touch ? 'Jump' : 'Shift', 'LB')
  if (watching)
    hint.textContent =
      'Watching ' +
      a.name +
      '   •   ' +
      promptFor(
        touch ? 'Strike / Tech' : layout.strike + ' / ' + layout.launch,
        'LB / RB',
      ) +
      ' switch'
  else if (!usingPad && !touch && keysHeld.shortcutsHeld())
    hint.textContent =
      layout.strike +
      ' Use   •   ' +
      layout.launch +
      ' Power   •   ' +
      layout.dodge +
      ' Moves   •   ' +
      layout.mobility +
      ' Track'
  else if (a.trip || a.onFerry) hint.textContent = 'Liberty Express'
  else if (action === 'outbound')
    hint.textContent = act + '   •   Ride the Liberty Express'
  else if (action === 'return')
    hint.textContent = act + '   •   Return to the Battery'
  else if (action === 'recruit')
    hint.textContent = act + '   •   Recruit defeated bandit'
  else if (a.ledge) hint.textContent = ''
  else if (a.grip >= 0)
    hint.textContent =
      sequence('M')[0] + ' Strike   •   Aim + ' + sequence('N')[0] + ' Throw'
  else if (a.climbing)
    hint.textContent =
      jump +
      ' to kick off   •   Release ' +
      promptFor(touch ? 'Climb' : layout.mobility, 'A') +
      ' to drop'
  else if (a.braking)
    hint.textContent =
      a.held & buttons.Space
        ? 'Release ' + fly + ' to drop   •   ' + jump + ' to zip'
        : 'Tap ' + jump + ' + ' + fly + ' to zip'
  else if (a.wall && !a.rope && !a.gliding)
    hint.textContent =
      'Hold ' +
      promptFor(touch ? 'Climb' : layout.mobility, 'A') +
      ' and steer into the wall to climb'
  else if (a.swimming)
    hint.textContent =
      jump +
      ' to leap   •   ' +
      promptFor(touch ? 'Dive' : layout.mobility, 'LT') +
      ' to dive'
  else if (a.miss > 0)
    hint.textContent =
      'No clear anchor   •   Aim toward a building and hold ' + fly
  else if (
    a.k === 3 &&
    a.vy < 0 &&
    !a.ground &&
    !a.zipTicks &&
    !a.bombTicks &&
    !a.stun &&
    !a.braking
  )
    hint.textContent =
      (a.gliding ? 'Release and tap ' : 'Tap ') +
      fly +
      ' for bomb lift   •   Double-tap to brake'
  else if ((a.rope || a.gliding) && game.t < 25)
    hint.textContent =
      'Release ' +
      fly +
      ' to coast   •   ' +
      'Double-tap ' +
      fly +
      ' to brake   •   ' +
      jump +
      ' to zip'
  else if (a.item)
    hint.textContent =
      promptFor(touch ? 'Tap power' : binds.power, '↓') +
      '   ' +
      powers[a.item].info
  else if (
    game.tracking === 'drone' &&
    !game.jobs.drop &&
    game.tick >= game.jobs.delivery
  )
    hint.textContent =
      sequence('N')[0] + '   Hit the courier, then catch the parcel'
  else if (game.tracking === 'fort' && game.tick >= game.jobs.raid)
    hint.textContent = 'Defeat the guards and reach the locker'
  else if (a.counterUntil > game.tick)
    hint.textContent =
      'Counter   •   ' + sequence('M')[0] + ' / ' + sequence('N')[0]
  else if (a.combo === 'MN' && a.confirmed && !a.pursuit)
    hint.textContent = jump + '   •   Pursue'
  else if (a.window && a.confirmed) hint.textContent = ''
  else if (!roaming && game.t < 7 && !crew)
    hint.textContent =
      'Tap ' + sequence('M')[0] + ' to strike   •   ' + act + ' to recruit'
  else if (game.t < 13)
    hint.textContent =
      'Hold ' +
      fly +
      (a.k === 3 ? ' to glide' : ' to swing') +
      '   •   ' +
      jump +
      ' to jump   •   ' +
      jump +
      ' + ' +
      fly +
      ' to zip'
  else if (!roaming && game.t < 19)
    hint.textContent =
      sequence('MNJMN').join(' ') + '   •   Launch, chase and slam'
  else if (a.flame) hint.textContent = sequence('N')[0] + '   ✦'
  else hint.textContent = ''
  wind(Math.hypot(a.vx, a.vy, a.vz))
  atlas($('radar'), game, a, yaw, false)
  if (modal === 'map') atlas($('atlas'), game, a, yaw, true)
}
let last = 0,
  accum = 0,
  lastInput = 0,
  radarAt = 0
const renderDue = frameLimiter()
function loop(now) {
  requestAnimationFrame(loop)
  if (!renderDue(now)) return
  const dt = clamp((now - last) / 1000, 0, 0.12)
  last = now
  readPad(dt)
  if (!game) {
    if (!usingPad && $('footerText').textContent.startsWith('LB'))
      $('footerText').textContent = footerText
    draw.menu(hero, now / 1000, dt, mx)
  } else if (!over && (!modal || net)) {
    const a = game.actors[id]
    const mask = heldMask()
    const look = !modal && lookKeys.step(dt)
    if (look) {
      manualUntil = now + 1350
      yaw += look.yaw
      pitch = clamp(pitch + look.pitch, -0.89, 1)
    } else if (watch >= 0 && now >= manualUntil && !modal) {
      const angle = watched().yaw - yaw
      yaw +=
        Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 4))
    }
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw))

    accum += dt
    while (accum >= 1 / 30) {
      accum -= 1 / 30
      const controlsNow = commands.sample(mask, yaw, pitch)
      const prev = !!a.rope,
        zip = a.zipTicks,
        brake = a.braking,
        braced = brake && (prev || a.gliding),
        lift = a.bombTicks
      if (net) {
        // Predict every simulation step. A changed button goes out on this
        // very tick, including release + re-press between rendered frames.
        if (
          socket?.readyState === 1 &&
          socket.bufferedAmount < 2400 &&
          (a.hp || now - lastInput >= 500)
        ) {
          const frame = prediction.record({
            ...controlsNow,
            tick: game.tick,
            parent: a.serial,
          })
          if (!a.hp || sendInput(frame)) {
            socket.send(controls(frame))
            lastInput = now
          }
        }
        for (const other of game.actors) advanceCombat(other)
        if (a.hp && !a.onFerry) integrate(a, controlsNow)
      } else if (!game.done) {
        game.step([controlsNow])
        events(game.events)
        if (!game.done && !a.hp && watch < 0) spectate()
        if (watch >= 0 && !watched().hp) cycleFighter()
        if (game.done) endAt = now + 850
      }

      if (a.bombTicks && !lift) sound('lift')
      else if (a.zipTicks && !zip) sound('zip')
      else if (a.braking && !brake) sound('brake')
      else if (a.braking && !braced && (a.rope || a.gliding)) sound('tension')
      else if (a.rope && !prev) sound('swing')
    }
    const target = focusedOpponent(game, watched())
    draw.game(game, watch >= 0 ? watch : id, yaw, pitch, now / 1000, dt, target)
    if (now >= radarAt) {
      hud(now)
      radarAt = now + 65
    }
    if (endAt && now > endAt) finish(game.winner)
  }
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
    if (padMask) commands.reset()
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
  if (axis(2) || axis(3)) manualUntil = performance.now() + 1350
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
  if (edge & 16384) {
    moves()
    return
  }
  if (edge & 32768) switchGoal()
  const mask = [
    16384, 256, 64, 128, 32, 32768, 4096, 16, 0, 0, 512, 0, 0, 8192,
  ].reduce((m, v, b) => (held & (1 << b) ? m | v : m), direction)
  const before = heldMask()
  padMask = mask
  change(heldMask() & ~before, before & ~heldMask())
}
