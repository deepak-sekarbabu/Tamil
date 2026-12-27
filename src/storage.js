export function readSetting(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeSetting(key, value) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage can be disabled (private mode) or full; the app still works in memory.
  }
}

export function readScore(key) {
  const score = Number(readSetting(key))
  return Number.isFinite(score) && score >= 0 ? Math.floor(score) : 0
}
