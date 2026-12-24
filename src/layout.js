export const mnb = {
  strike: 'M',
  launch: 'N',
  dodge: 'B',
  use: 'E',
  climb: 'F',
  dive: 'V',
  sprint: 'Q',
  power: 'R',
  map: 'G',
  moves: 'L',
  track: 'T',
}
export const classic = {
  ...mnb,
  strike: 'J',
  launch: 'K',
  dodge: 'L',
  map: 'M',
  moves: 'B',
}
export const presets = { mnb, classic }
export const actions = {
  strike: 'Strike',
  launch: 'Technique',
  dodge: 'Dodge',
  climb: 'Climb',
  dive: 'Dive',
  sprint: 'Boost',
  use: 'Interact',
  power: 'Power',
  map: 'City map',
  moves: 'Move list',
  track: 'Next objective',
}
const valid = (k) =>
  typeof k === 'string' && /^[A-Z]$/.test(k) && !'WASD'.includes(k)
export function rebind(current, action, key) {
  if (!Object.hasOwn(actions, action) || !valid(key)) return null
  const layout = { ...current }
  const other = Object.keys(actions).find((a) => current[a] === key)
  if (other) layout[other] = current[action]
  layout[action] = key
  return layout
}
export function savedLayout(json) {
  try {
    const data = JSON.parse(json)
    const keys = Object.keys(actions).filter((a) => data[a] !== undefined)
    const letters = keys.map((a) => data[a])
    if (
      keys.length < 6 ||
      !letters.every(valid) ||
      new Set(letters).size !== keys.length
    )
      return mnb
    // Preserve old custom bindings, migrating the two built-in six-key layouts.
    if (
      !data.dodge &&
      data.strike === 'M' &&
      data.launch === 'N' &&
      data.use === 'B' &&
      data.map === 'G' &&
      data.moves === 'L' &&
      data.track === 'T'
    )
      return mnb
    return keys.reduce((layout, a) => rebind(layout, a, data[a]), { ...mnb })
  } catch {
    return mnb
  }
}
