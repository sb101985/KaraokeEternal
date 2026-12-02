export const QUEUE_SINGER_EVENT = 'kk-queue-singer'

/** Baylor Lab: admins pick who sings before a song is queued */
export const openQueueSinger = (detail: { songId: number, duet?: boolean }) =>
  window.dispatchEvent(new CustomEvent(QUEUE_SINGER_EVENT, { detail }))
