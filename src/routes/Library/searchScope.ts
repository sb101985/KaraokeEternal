// Baylor Lab: search in song titles, artists, or both. Shared by the desktop and
// phone libraries and remembered on this device.
import { useMemo, useSyncExternalStore } from 'react'
import { useAppSelector } from 'store/hooks'

export type SearchScope = 'both' | 'title' | 'artist'

export const SCOPES: [SearchScope, string, string][] = [
  // value, label, short label (phones)
  ['both', 'Songs & artists', 'Both'],
  ['title', 'Song titles', 'Songs'],
  ['artist', 'Artists', 'Artists'],
]

export const scopePlaceholder = (scope: SearchScope) =>
  scope === 'title' ? 'Search song titles' : scope === 'artist' ? 'Search artists' : 'Search songs and artists'

const KEY = 'bl-search-scope'
const listeners = new Set<() => void>()

const read = (): SearchScope => {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'title' || v === 'artist' ? v : 'both'
  } catch {
    return 'both'
  }
}

let current: SearchScope = read()

export const setSearchScope = (v: SearchScope) => {
  current = v
  try {
    localStorage.setItem(KEY, v)
  } catch { /* ignore */ }
  listeners.forEach(fn => fn())
}

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const useSearchScope = () => useSyncExternalStore(subscribe, () => current, () => current)

// accent/punctuation-insensitive text for the Songs-only / Artists-only searches
export const foldText = (str: string) => str.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\s+&\s+/g, ' and ').replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim()

/**
 * Song ids matching the query in the chosen scope. 'both' uses the regular fuzzy
 * results (passed in); titles-only / artists-only need every word to appear,
 * with exact and starts-with matches first.
 */
export const useScopedSongs = (scope: SearchScope, query: string, bothResult: number[]) => {
  const songs = useAppSelector(state => state.songs)
  const artists = useAppSelector(state => state.artists)

  // folded once per library load, not on every keystroke (18k songs)
  const foldedTitles = useMemo(() => new Map(songs.result.map(id => [id, foldText(songs.entities[id]?.title ?? '')])), [songs])
  const foldedArtists = useMemo(() => {
    const byArtist = new Map(artists.result.map(id => [id, foldText(artists.entities[id].name)]))
    return new Map(songs.result.map(id => [id, byArtist.get(songs.entities[id]?.artistId) ?? '']))
  }, [songs, artists])

  return useMemo(() => {
    const q = query.trim()
    if (!q || scope === 'both') return bothResult
    const words = foldText(q).split(' ').filter(Boolean)
    if (!words.length) return bothResult
    const folded = scope === 'title' ? foldedTitles : foldedArtists
    const phrase = words.join(' ')
    const hits: { id: number, rank: number }[] = []
    songs.result.forEach((id) => {
      const text = folded.get(id) ?? ''
      if (!words.every(w => text.includes(w))) return
      hits.push({ id, rank: text === phrase ? 0 : text.startsWith(phrase) ? 1 : text.includes(' ' + words[0]) ? 2 : 3 })
    })
    return hits.sort((a, b) => a.rank - b.rank).map(h => h.id)
  }, [scope, query, bothResult, songs, foldedTitles, foldedArtists])
}
