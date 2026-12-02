export const OPEN_EVENT = 'kk-request-open'

export interface RequestPrefill { artist?: string, title?: string, version?: boolean }

/** Baylor Lab: open the request dialog from anywhere, optionally prefilled.
 *  version: the song is already in the library and a different karaoke version is wanted */
export const openRequestSong = (prefill?: RequestPrefill) =>
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: prefill ?? {} }))
