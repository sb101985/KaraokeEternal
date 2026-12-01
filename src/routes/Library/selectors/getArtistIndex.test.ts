import { describe, it, expect } from 'vitest'
import { splitArtists } from './getArtistIndex'

const known = new Set(['50cent', 'eminem', 'brooksdunn', 'adamlevine', 'garthbrooks'])

describe('splitArtists', () => {
  it('splits collaborations when a part is a known artist', () => {
    expect(splitArtists('50 Cent & Eminem', known)).toEqual(['50 Cent', 'Eminem'])
    expect(splitArtists('50 Cent & Nate Dogg', known)).toEqual(['50 Cent', 'Nate Dogg'])
  })
  it('always splits featured artists', () => {
    expect(splitArtists('50 Cent ft. Eminem & Adam Levine', known)).toEqual(['50 Cent', 'Eminem', 'Adam Levine'])
    expect(splitArtists('Pitbull feat. Ke$ha', known)).toEqual(['Pitbull', 'Ke$ha'])
  })
  it('keeps bands whole', () => {
    expect(splitArtists('Brooks & Dunn', known)).toEqual(['Brooks & Dunn'])
    expect(splitArtists('Earth, Wind & Fire', known)).toEqual(['Earth, Wind & Fire'])
    expect(splitArtists('Simon & Garfunkel', known)).toEqual(['Simon & Garfunkel'])
  })
})
