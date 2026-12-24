// All keyboard layouts feed the same action bits. Movement has two fixed sets
// so changing combat keys never changes steering or climb and dive chords.
export const classic = {
  strike: 'J',
  launch: 'K',
  use: 'E',
  map: 'M',
  moves: 'B',
  track: 'T',
}
export const mnb = {
  ...classic,
  strike: 'M',
  launch: 'N',
  use: 'B',
  map: 'G',
  moves: 'L',
}
export const presets = { classic, mnb }
export const actions = {
  strike: 'Strike',
  launch: 'Launch',
  use: 'Interact',
  map: 'City map',
  moves: 'Move list',
  track: 'Next objective',
}

const assignable = (key) =>
  typeof key === 'string' && /^[A-Z]$/.test(key) && !'WASD'.includes(key)
export function savedLayout(json) {
  try {
    const data = JSON.parse(json)
    const keys = Object.keys(actions).map((a) => data[a])
    if (keys.every(assignable) && new Set(keys).size === keys.length)
      return Object.fromEntries(Object.keys(actions).map((a) => [a, data[a]]))
  } catch {
    /* Empty or invalid saved settings use the default controls. */
  }
  return classic
}
export function rebind(layout, action, key) {
  if (!Object.hasOwn(actions, action) || !assignable(key)) return null
  const next = { ...layout }
  const previous = Object.keys(actions).find((a) => layout[a] === key)
  if (previous) next[previous] = layout[action]
  next[action] = key
  return next
}
