// Baylor Lab: open the player in its own window (easy to drag to the TV and make fullscreen)
const openPlayerWindow = (e?: { preventDefault: () => void, button?: number, ctrlKey?: boolean, metaKey?: boolean }) => {
  // let middle-click / Ctrl-click still open a tab
  if (e && (e.button === 1 || e.ctrlKey || e.metaKey)) return
  e?.preventDefault()
  const url = new URL('player', document.baseURI).href
  const w = Math.min(1280, screen.availWidth)
  const h = Math.min(760, screen.availHeight)
  const left = Math.round((screen.availWidth - w) / 2)
  const top = Math.round((screen.availHeight - h) / 2)
  const win = window.open(url, 'bl-karaoke-player', `popup=yes,width=${w},height=${h},left=${left},top=${top}`)
  if (win) win.focus()
  else window.open(url, '_blank') // popups blocked: fall back to a tab
}

export default openPlayerWindow
