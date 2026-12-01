// The link guests use to join a room (same as the on-screen QR code)
import type { IRoomPrefs } from 'shared/types'

export const getBaseURL = (customURL?: string) => {
  // an admin-supplied URL is unconstrained, so anything unparseable falls back
  if (customURL) {
    try {
      return new URL(customURL)
    } catch { /* fall through */ }
  }
  const url = new URL(window.location.href)
  url.pathname = new URL(document.baseURI).pathname
  url.search = ''
  url.hash = ''
  return url
}

const PUBLIC_URL = 'https://karaoke.baylorlab.com/'

/** forPrint: a LAN address (192.168.x.x, localhost, *.lan) is swapped for the public one */
const roomJoinURL = (roomId: number, qr?: Partial<IRoomPrefs['qr']>, forPrint = false) => {
  let url = getBaseURL(qr?.url)
  if (forPrint && !qr?.url && /^(localhost|\d+\.\d+\.\d+\.\d+|.*\.lan|.*\.local)$/i.test(url.hostname)) url = new URL(PUBLIC_URL)
  url.searchParams.set('roomId', String(roomId))
  if (qr?.password) url.searchParams.set('password', btoa(qr.password))
  return url.href
}

export default roomJoinURL
