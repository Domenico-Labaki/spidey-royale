// Five remappable letters. Derived actions follow the chosen letters so
// neither a preset change nor a custom layout can leave a stale shortcut.
export const mnb = Object.freeze({
  strike: 'M',
  launch: 'N',
  dodge: 'B',
  mobility: 'J',
  utility: 'K',
})
export const classic = Object.freeze({
  strike: 'J',
  launch: 'K',
  dodge: 'L',
  mobility: 'M',
  utility: 'B',
})
export const presets = { mnb, classic }
export const actions = {
  strike: 'Strike',
  launch: 'Technique',
  dodge: 'Dodge',
  mobility: 'Move skill',
  utility: 'Map / combos',
}
export function shortcuts(layout) {
  const chord = (key) => layout.utility + ' + ' + layout[key]
  return {
    map: layout.utility,
    use: chord('strike'),
    power: chord('launch'),
    moves: chord('dodge'),
    track: chord('mobility'),
  }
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
    if (!data || typeof data !== 'object') return mnb
    const compact = 'utility' in data || 'mobility' in data
    const keys = compact
      ? Object.keys(actions)
      : ['strike', 'launch', 'dodge'].filter((a) => data[a] != null)
    if (!compact && (keys.length < 2 || !data.use || !data.map)) return mnb
    const letters = keys.map((a) => data[a])
    if (!letters.every(valid) || new Set(letters).size !== keys.length)
      return mnb
    // Preserve combat muscle memory from the two older, longer layouts.
    const base = data.strike === 'J' && data.launch === 'K' ? classic : mnb
    return keys.reduce((layout, key) => rebind(layout, key, data[key]), {
      ...base,
    })
  } catch {
    return mnb
  }
}
