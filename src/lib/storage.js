export function readSetting(key, storage = 'localStorage') {
  try {
    return window[storage].getItem(key)
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    console.warn(`Cannot read ${key}:`, error)
    return null
  }
}

export function writeSetting(key, value, storage = 'localStorage') {
  try {
    window[storage].setItem(key, value)
    return true
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    console.warn(`Cannot store ${key}:`, error)
    return false
  }
}
