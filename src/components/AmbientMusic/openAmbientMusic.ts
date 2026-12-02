export const AMBIENT_MUSIC_EVENT = 'bl-ambient-music'

/** Baylor Lab: open the background-music panel */
export const openAmbientMusic = () => window.dispatchEvent(new CustomEvent(AMBIENT_MUSIC_EVENT))
