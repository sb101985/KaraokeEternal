// Baylor Lab: on very wide screens running at 100% scaling (1440p, ultrawide, 4K) the app is drawn
// tiny and spread thin. Scale it up so it lays out like a ~1900px-wide screen. The player (a TV)
// sizes itself to the window, so it's left alone. Safari's older `zoom` reports pointer positions
// differently, so it keeps the normal size (its users can still use ⌘+).
const START = 2200
const TARGET = 1900

const isSafari = typeof navigator !== 'undefined' && /^((?!chrome|chromium|android|crios|fxios).)*safari/i.test(navigator.userAgent)
const isPlayerPath = () => /\/player\/?$/.test(window.location.pathname)

export const getScreenScale = (): number => {
  if (isSafari || isPlayerPath()) return 1
  const w = window.innerWidth
  return w >= START ? Math.min(2, Math.round((w / TARGET) * 20) / 20) : 1
}

/** sets the page zoom for this window size; returns it */
export const applyScreenScale = (): number => {
  const z = getScreenScale()
  document.documentElement.style.zoom = z === 1 ? '' : String(z)
  return z
}

/** the window size in the app's (zoomed) CSS pixels */
export const viewportSize = () => {
  const z = getScreenScale()
  return { innerWidth: Math.round(window.innerWidth / z), innerHeight: Math.round(window.innerHeight / z) }
}

/** the current zoom, for turning pointer/viewport coordinates into positions inside the page */
export const currentScale = (): number => parseFloat(document.documentElement.style.zoom) || 1
