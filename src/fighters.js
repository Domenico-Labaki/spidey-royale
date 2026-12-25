// Device-independent input bits. A press and its release may arrive in one tick.
export const buttons = Object.freeze({
  W: 1,
  S: 2,
  A: 4,
  D: 8,
  Space: 16,
  Shift: 32,
  M: 64,
  N: 128,
  B: 256,
  Sprint: 512,
  Brake: 2048, // double tap intent, never held
  Ctrl: 4096,
  R: 8192,
  Climb: 16384,
  Use: 32768,
})
export const banditHealth = 52
export const heroes = [
  {
    name: 'Spider-Man',
    role: 'Momentum striker',
    color: '#ff4931',
    glow: '#80fffc',
    hp: 200,
    desc: 'Use a long arc to build speed. Reel a rival in or convert your swing into a driving kick.',
  },
  {
    name: 'Black Cat',
    role: 'Acrobat',
    color: '#d3a3ff',
    glow: '#f598ff',
    hp: 200,
    desc: 'Turn a short grapple into a flank. Vault around an opponent to attack from the side.',
  },
  {
    name: 'Venom',
    role: 'Heavy grappler',
    color: '#26e2bd',
    glow: '#43ffd5',
    hp: 200,
    desc: 'Brace before a tendril pull. Sweep nearby rivals aside, then secure a close grip.',
  },
  {
    name: 'Green Goblin',
    role: 'Glider ace',
    color: '#73ed80',
    glow: '#ffb130',
    hp: 200,
    desc: 'Bank into a pass. Fire from range or flare the board for a close sweep.',
  },
]
export const comboWindow = 0.94
// Each row is a playable branch. Prefixes select the entry state, J is deliberate
// pursuit, and d indicates pitching the throw down with the back direction.
const branches = [
  [
    'Ground',
    [
      ['M', 1, 6, 'Open with a quick strike'],
      ['MM', 2, 7, 'Step into a cross'],
      ['MMM', 3, 12, 'Drive the opponent back'],
      ['MMN', 12, 11, 'Turn into a low sweep'],
      ['N', 6, 6, 'Use your signature technique'],
      ['NM', 13, 8, 'Close with an elbow'],
      ['NMM', 3, 11, 'Finish with a rising heel'],
      ['NMN', 5, 10, 'Break the rhythm with a heavy strike'],
    ],
  ],
  [
    'Launch and pursue',
    [
      ['MN', 4, 5, 'Launch the target and stay grounded'],
      ['MNJM', 1, 6, 'Jump after the launch and strike'],
      ['MNJN', 6, 7, 'Catch the rising target'],
      ['MNJMM', 3, 8, 'Send your rival across the gap'],
      ['MNJMN', 5, 8, 'Drive your rival downward'],
      ['MNJNN', 15, 7, 'Dive after the catch'],
    ],
  ],
  [
    'Airborne',
    [
      ['aM', 3, 7, 'Lead with the outside foot'],
      ['aN', 6, 8, 'Change spacing in the air'],
      ['aMM', 2, 9, 'Stall a fall with a cross'],
      ['aMN', 5, 11, 'Spike your opponent'],
      ['aNM', 13, 10, 'Follow through with an elbow'],
      ['aNN', 15, 12, 'Commit to the descent'],
    ],
  ],
  [
    'Swing or ride',
    [
      ['tM', 3, 8, 'Strike through your arc'],
      ['tN', 6, 7, 'Use your technique on the pass'],
      ['tMM', 12, 11, 'Sweep across the line'],
      ['tNM', 15, 12, 'Drop into a diving kick'],
    ],
  ],
  [
    'Timed dodge',
    [
      ['cM', 10, 9, 'Sidestep a hit, then counter'],
      ['cN', 6, 8, 'Punish a missed strike from range'],
      ['cMM', 13, 10, 'Return with a close elbow'],
      ['cNM', 4, 11, 'Lift your opponent after the reversal'],
    ],
  ],
  [
    'Close grab',
    [
      ['gN', 7, 3, 'Hold back and use Technique to grab'],
      ['gNM', 14, 11, 'Strike and release'],
      ['gNN', 9, 10, 'Aim and throw'],
      ['gNdN', 9, 12, 'Hold back to throw downward'],
    ],
  ],
  [
    'While climbing',
    [
      ['wM', 11, 9, 'Spring off the wall'],
      ['wN', 6, 8, 'Use a technique from cover'],
      ['wMN', 5, 11, 'Strike down after the leap'],
      ['wNM', 3, 11, 'Kick away from the edge'],
    ],
  ],
]
// Character-specific names, motion and impact profiles. IDs are stable on the wire.
const names = [
  'Quick stitch|Right hook|Pendulum heel|Low orbit|Reel in|Short circuit|Arc kick|Spindle|Pop fly|Sky jab|High line|Roof runner|Street level|Needle drop|Air brake|Crosswind|Hang time|Drop stitch|Slip knot|Plummet|Flyby|Sling pull|Orbit sweep|Comet kick|Rebound|Trip line|Cutback|Upswing|Wrist catch|Short hook|Sidewinder|Downspout|Wall spring|Corner line|Gutter drop|Rail kick',
  'Velvet paw|Cross scratch|High heel|Ankle pick|Side vault|Open palm|Dancer|Curtain fall|Catapult|Feather tap|Silk turn|Split leap|Pounce|Heel dive|Half spin|Air vault|Pirouette|Claw drop|Blind spot|Swan dive|Moon step|Lateral vault|Fan kick|Rooftop dive|Riposte|Disappear|Back elbow|Reversal|Wrist lock|Palm check|Hip toss|Leg trip|Wall flip|Vault feint|Downbeat|Cat leap',
  'Knuckle|Hammer fist|Bone kick|Crowd sweep|Tendril pull|Shoulder check|Heavy boot|Pile driver|Heave|Sky fist|Snatch|Rupture|Crater|Dead weight|Rake|Air drag|Backhand|Sinkhole|Heavy elbow|Meteor|Shoulder rush|Tendon line|Whirlwind|Breach|Retort|Drag back|Jawbreaker|Rising tide|Bear hug|Vice|Hurl|Ground pound|Wall rush|Ledge pull|Cave in|Break free',
  'Jab|Armor check|Thruster kick|Wing cut|Pulse shot|Shield bash|Power heel|Ground burst|Ignition|Spark|Air burst|Jet wash|Backblast|Payload|Blade kick|Flak|Throttle|Bomb drop|Overtake|Nosedive|Strafe|Volley|Blade pass|Crash dive|Return fire|Flash bomb|Steel elbow|Eject|Gauntlet clamp|Shock grip|Catapult throw|Forced landing|Scramble|Corner shot|Drop charge|Jet kick',
].map((s) => s.split('|'))
const techniques = [
  [6, 17, 'Pull toward you'],
  [11, 6.6, 'Vault to the flank'],
  [6, 12, 'Drag into close range'],
  [6, 24, 'Fire a burst'],
]
const books = heroes.map((_, k) => {
  let id = 0
  return branches.flatMap(([category, entries]) =>
    entries.map(([code, base, damage, description]) => {
      const tech = base === 6
      const [kind, range, tip] = techniques[k]
      let action = tech ? kind : base
      if (k === 2 && ['MMM', 'tM', 'aMM'].includes(code)) action = 12
      if (k === 1 && ['NM', 'cM', 'wNM'].includes(code)) action = 11
      if (k === 3 && ['tM', 'MMN', 'aM'].includes(code)) action = 12
      const reach = tech
        ? range
        : base === 7
          ? [2.7, 2.5, 3.7, 2.8][k]
          : base === 9 || base === 14
            ? 3.7
            : base === 15 || base === 11 || code.startsWith('t')
              ? 6
              : base === 12 || base === 10
                ? 4.3
                : 3.45
      return Object.freeze({
        id: ++id,
        code,
        category,
        name: names[k][id - 1],
        action,
        damage,
        reach,
        description: tech
          ? tip + ' · ' + description.toLowerCase()
          : description,
      })
    }),
  )
})
const byCode = books.map((book) => new Map(book.map((m) => [m.code, m])))
export const routes = (k) => books[k] || books[0]
export const moveByCode = (k, code) => byCode[k]?.get(code)
const nextRoutes = books.map(
  (book) =>
    new Map(
      book.map(({ code }) => [
        code,
        book.filter(
          (m) =>
            m.code.startsWith(code) &&
            /^[Jd]?[MN]$/.test(m.code.slice(code.length)),
        ),
      ]),
    ),
)
export const followups = (k, code) => nextRoutes[k]?.get(code) || []
// Timing comes from the same integer tick definitions as the poses.
const startup = [0, 3, 4, 5, 5, 6, 5, 4, 0, 4, 3, 5, 6, 4, 3, 6]
export function contactTime(action, code, k = 0) {
  if (!action || action === 8) return 0
  // Give the opponent a readable opening. Follow-ups and counters stay fast.
  const opener = code === 'M' ? 7 : code === 'N' ? 8 : code === 'gN' ? 8 : 0
  return (
    ((opener || startup[action]) +
      [0, -1, 1, 0][k] +
      (k === 3 && action === 6 ? 1 : 0)) /
    30
  )
}
export function actionDuration(action, code, k = 0) {
  if (!action) return 0
  if (action === 8) return 10 / 30
  const end = followups(k, code).length === 0
  return contactTime(action, code, k) + (end ? 8 : 5) / 30
}
