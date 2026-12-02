// Baylor Lab: the library goes out (and is kept on devices) as rows instead of keyed objects.
// For 17k songs that's ~0.75 MB instead of ~2.1 MB before compression (~290 KB vs ~500 KB after),
// and much less for a phone to parse.
import type { Artist, Song } from './types.js'

export interface LibraryData {
  artists: { result: number[], entities: Record<number, Artist> }
  songs: { result: number[], entities: Record<number, Song> }
  version: number
}

/** songs: [songId, artistId, title, duration, numMedia]; artists: [artistId, name] (both in display order) */
export interface PackedLibrary {
  v: number
  s: [number, number, string, number, number][]
  a: [number, string][]
}

export const isPackedLibrary = (p: unknown): p is PackedLibrary =>
  !!p && typeof p === 'object' && Array.isArray((p as PackedLibrary).s) && Array.isArray((p as PackedLibrary).a)

export function packLibrary (lib: Omit<LibraryData, 'version'>, version: number): PackedLibrary {
  return {
    v: version,
    s: lib.songs.result.map((id) => {
      const s = lib.songs.entities[id]
      return [s.songId, s.artistId, s.title, Math.round(s.duration || 0), s.numMedia]
    }),
    a: lib.artists.result.map(id => [id, lib.artists.entities[id].name]),
  }
}

export function unpackLibrary (p: PackedLibrary): LibraryData {
  const songs: LibraryData['songs'] = { result: [], entities: {} }
  const songIdsByArtist: Record<number, number[]> = {}

  for (const [songId, artistId, title, duration, numMedia] of p.s) {
    songs.result.push(songId)
    songs.entities[songId] = { songId, artistId, title, duration, numMedia }
    ;(songIdsByArtist[artistId] ??= []).push(songId)
  }

  const artists: LibraryData['artists'] = { result: [], entities: {} }
  for (const [artistId, name] of p.a) {
    artists.result.push(artistId)
    artists.entities[artistId] = { artistId, name, songIds: songIdsByArtist[artistId] ?? [] } as Artist
  }

  return { artists, songs, version: p.v }
}
