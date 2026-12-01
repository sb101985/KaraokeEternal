// Baylor Lab: list collaborations under each artist — "50 Cent & Eminem" shows under 50 Cent and Eminem.
// An act with 3+ songs of its own keeps its own entry too.
// Featured artists (feat./ft./featuring) are always split out. "&", "and", "x", "+", "," and "with" split
// only when at least one part is already an artist on its own, so bands like "Brooks & Dunn" or
// "Earth, Wind & Fire" stay whole. Parts that aren't artists yet get an entry of their own.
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

const key = (s: string) => s.toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '')

// stable negative ids for artists that only appear in collaborations
const virtualId = (k: string) => {
  let h = 0
  for (let i = 0; i < k.length; i++) h = (Math.imul(h, 31) + k.charCodeAt(i)) | 0
  return -Math.abs(h || 1)
}

export const splitArtists = (name: string, known: Set<string>): string[] => {
  const [main, ...featured] = name.split(FEAT)
  const parts: string[] = []
  const groups = [main, ...featured]
  for (const g of groups) {
    const bits = g.split(JOIN).map(b => b.trim()).filter(Boolean)
    if (bits.length > 1 && bits.some(b => known.has(key(b))) && bits.every(b => key(b).length > 1)) {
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
  const byKey = new Map<string, number>()
  artists.result.forEach((id) => {
    const k = key(artists.entities[id].name)
    known.add(k)
    if (!byKey.has(k)) byKey.set(k, id)
  })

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
    const targets = parts.length > 1
      ? [...parts.map(ensure), ...(a.songIds.length >= 3 ? [ensure(a.name)] : [])]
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
