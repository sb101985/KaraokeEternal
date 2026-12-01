export const OPEN_EVENT = 'kk-request-open'

/** Baylor Lab: open the request dialog from anywhere, optionally prefilled */
export const openRequestSong = (prefill?: { artist?: string, title?: string }) =>
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: prefill ?? {} }))
