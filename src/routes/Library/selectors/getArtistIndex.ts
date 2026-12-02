// Baylor Lab: list collaborations under each artist — "50 Cent & Eminem" shows under 50 Cent and Eminem.
// A duo/group with 3+ songs of its own keeps its own entry too ("Sonny & Cher"), unless every member
// already has an entry or is clearly a person ("Willie Nelson & Waylon Jennings" lists under each).
// Featured artists (feat./ft./featuring) are always split out. "&", "and", "x", "+", "," and "with" split
// only when at least one part is already an artist on its own (or is one through another
// collaboration: "David Guetta & Afrojack" makes Afrojack an artist, so "Afrojack & Eva Simons"
// splits too), so bands like "Brooks & Dunn" or "Earth, Wind & Fire" stay whole. Parts that
// aren't artists yet get an entry of their own.
import { createSelector } from '@reduxjs/toolkit'
import { RootState } from 'store/store'
import type { Artist } from 'shared/types'

export interface ArtistIndex {
  result: number[]
  entities: Record<number, Artist>
  /** artistIds each library artist's songs are listed under (for "Show all by …") */
  membersOf: Record<number, number[]>
}

const FEAT = /\s+(?:feat\.?|ft\.?|featuring)\s+/i
const JOIN = /\s*,\s*|\s+(?:&|and|x|\+|with|vs\.?)\s+/i

const key = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\$/g, 's').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '')

// stable negative ids for artists that only appear in collaborations
const virtualId = (k: string) => {
  let h = 0
  for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0
  return -Math.abs(h || 1)
}

// "Rae Sremmurd & Gucci Mane": every part reads like a person's (or act's) full name, so it's a
// collaboration even when neither has songs of their own. Single words ("Simon & Garfunkel",
// "Earth, Wind & Fire") and backing bands ("& The Pips", "& His Comets") stay whole.
const looksLikePerson = (b: string) => b.split(/\s+/).length >= 2
  && !/^(the|his|her|their|its)\b/i.test(b)
  && !/\b(band|boys|girls|orchestra|brothers|sisters|gang|crew|family|singers|choir|trio|quartet|cast)$/i.test(b)

export const splitArtists = (name: string, known: Set<string>): string[] => {
  const [main, ...featured] = name.split(FEAT)
  const parts: string[] = []
  const groups = [main, ...featured]
  for (const g of groups) {
    const bits = g.split(JOIN).map(b => b.trim()).filter(Boolean)
    if (bits.length > 1 && bits.every(b => key(b).length > 1) && (bits.some(b => known.has(key(b))) || bits.every(looksLikePerson))) {
      parts.push(...bits)
    } else {
      parts.push(g.trim())
    }
  }
  return parts.filter(Boolean)
}

const getArtists = (state: RootState) => state.artists

const getArtistIndex = createSelector([getArtists], (artists): ArtistIndex => {
  const known = new Set<string>()
  const solo = new Set<string>() // artists in the library under their own name
  const byKey = new Map<string, number>()
  artists.result.forEach((id) => {
    const k = key(artists.entities[id].name)
    known.add(k)
    solo.add(k)
    if (!byKey.has(k)) byKey.set(k, id)
  })
  // people who only appear in collaborations count as known once a split reveals them
  for (let pass = 0; pass < 4; pass++) {
    const before = known.size
    artists.result.forEach((id) => {
      splitArtists(artists.entities[id].name, known).forEach(p => known.add(key(p)))
    })
    if (known.size === before) break
  }

  const entities: Record<number, Artist> = {}
  const membersOf: Record<number, number[]> = {}
  const songSets: Record<number, Set<number>> = {}

  const ensure = (name: string): number => {
    const k = key(name)
    let id = byKey.get(k)
    if (id === undefined) {
      id = virtualId(k)
      byKey.set(k, id)
    }
    if (!entities[id]) {
      const src = artists.entities[id]
      entities[id] = { artistId: id, name: src ? src.name : name, songIds: [] }
      songSets[id] = new Set()
    }
    return id
  }

  artists.result.forEach((id) => {
    const a = artists.entities[id]
    const parts = splitArtists(a.name, known)
    // an act with several songs of its own (Sonny & Cher) keeps its entry as well
    const keepWhole = a.songIds.length >= 3 && !FEAT.test(a.name)
      && !parts.every(p => solo.has(key(p))) && !parts.every(looksLikePerson)
    const targets = parts.length > 1
      ? [...parts.map(ensure), ...(keepWhole ? [ensure(a.name)] : [])]
      : [ensure(a.name)]
    membersOf[id] = targets
    targets.forEach((t) => {
      a.songIds.forEach((s) => {
        if (!songSets[t].has(s)) {
          songSets[t].add(s)
          entities[t].songIds.push(s)
        }
      })
    })
  })

  const result = Object.keys(entities).map(Number)
    .filter(id => entities[id].songIds.length)
    .sort((x, y) => entities[x].name.localeCompare(entities[y].name, undefined, { sensitivity: 'base', numeric: true }))

  return { result, entities, membersOf }
})

export default getArtistIndex
