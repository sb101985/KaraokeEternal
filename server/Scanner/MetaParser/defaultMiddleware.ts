const m = new Map()

export default m

// Baylor Lab: bump when the parsing below changes, so the next scan re-reads every file
export const PARSER_REV = 6

// ----------------------
// begin middleware stack
// ----------------------

m.set('normalize whitespace', (ctx, next) => {
  ctx.name = ctx.name.replace(/_/g, ' ') // underscores to spaces
  ctx.name = ctx.name.replace(/ {2,}/g, ' ') // multiple spaces to single
  next()
})

// Baylor Lab: "With Backing Vocals" is worth keeping (it's a different version to sing over), but in one
// consistent form at the end of the title; "Without/No Backing Vocals" is just the normal karaoke track
m.set('backing vocals', (ctx, next) => {
  ctx.name = ctx.name.replace(/\s*[-–—]\s*lead vocals? removed\b/i, '')
  const without = /\s*(?:[-–—]\s*|[([{]\s*)?\b(?:without|no|w\/o|w-o)\s+(?:some\s+)?backing vocals\b\s*[)\]}]?/i
  const withBv = /\s*(?:[-–—]\s*|[([{]\s*)?(?:\+\s*|\b)(?:(?:with|w\/|w-)\s*(?:some\s+)?backing vocals\b|backing vocals(?=\s*[)\]}]))\s*[)\]}]?/i
  ctx.name = ctx.name.replace(without, '')
  if (withBv.test(ctx.name)) {
    ctx.backingVocals = true
    ctx.name = ctx.name.replace(withBv, '')
  }
  if (/\s*\(ch(?:œ|oe)urs\)/i.test(ctx.name)) { // French uploads: "(chœurs)" = with backing vocals
    ctx.backingVocals = true
    ctx.name = ctx.name.replace(/\s*\(ch(?:œ|oe)urs\)/i, '')
  }
  next()
})

m.set('de-karaoke', (ctx, next) => {
  // 'karaoke' or 'vocal' surrounded by (), [], or {}
  ctx.name = ctx.name.replace(/[([{](?=[^([{]*$).*(?:karaoke|vocal).*[)\]}]/i, '')
  next()
})

// Baylor Lab: drop a trailing [brand] tag (e.g. "[Sing King]", "[Z Karaoke]") so it doesn't end up in the title
m.set('de-brand', (ctx, next) => {
  // descriptors like [duet], [live] or [acoustic] are part of the song and stay
  ctx.name = ctx.name.replace(/\s*\[(?![^[\]]*\b(?:duet|live|acoustic|remix|version|edit|explicit|clean|mix)\b)[^[\]]*\]\s*$/i, '')
  ctx.name = ctx.name.replace(/^\s*\[[^[\]]*\]\s*/, '') // and a leading one: "[KaraMetal] Damn Yankees - ..."
  next()
})

// Baylor Lab: bracketed clutter from video uploads anywhere in the name: "(Karaoke Version)",
// "{Karaoke with Lyrics)", "(w-video background)", "[HD]", catalog numbers like "(KY.88281)", release years
m.set('de-junk', (ctx, next) => {
  ctx.name = ctx.name
    .replace(/\s*[([{][^()[\]{}]*(?:karaoke|\blyrics?\b|\binstrumental\b|\bw[-/ ]+video background\b|\bhd\b|\bhq(?: audio)?\b|\b4k\b|\bofficial (?:music )?(?:video|audio|lyric video)\b)[^()[\]{}]*[)\]}]/gi, '')
    .replace(/\s*\((?=[^)]*\d)[A-Z]{2,5}[ .-]?\d{2,6}\)/g, '')
    .replace(/\s*\((?:19|20)\d{2}\)/g, '')
    .replace(/\s*@\w*karaoke\w*/gi, '') // channel handles: "@StingrayKaraoke"
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '') // emoji: "Shawty Karaoke 🎤"
    .replace(/ {2,}/g, ' ')
    .trim()
  next()
})

// --------------
// parse
// --------------

// detect delimiter and split to parts
m.set('split', (ctx, next) => {
  const inTheStyleOf = ctx.name.match(/ in the style of /i)

  ctx.cfg = {
    delimiter: inTheStyleOf ? inTheStyleOf[0] : '-',
    artistOnLeft: !inTheStyleOf,
    ...ctx.cfg,
  }

  // allow leading and/or trailing space when searching for delimiter,
  // then pick the match with the most whitespace (longest match) as it's
  // most likely to be the actual delimiter rather than a false positive
  const d = ctx.cfg.delimiter instanceof RegExp ? ctx.cfg.delimiter : new RegExp(` ?${ctx.cfg.delimiter} ?`, 'g')
  const matches = ctx.name.match(d)

  if (!matches) {
    throw new Error('no artist/title delimiter in filename')
  }

  const longest = matches.reduce((a, b) => a.length > b.length ? a : b)
  ctx.parts = ctx.name.split(longest)

  if (ctx.parts.length < 2) {
    throw new Error('no artist/title delimiter in filename')
  }

  // Baylor Lab: the library is organized Artist/Artist - Title, so the folder says where the artist
  // ends ("10 Years - Wasteland - Karaoke") and which side it's on ("Rainbow - Kacey Musgraves")
  const folder = folderArtist(ctx)
  // (a one- or two-letter folder is usually a name cut at a slash, like AC/DC, so it can't be trusted)
  if (folder && folder.length > 2) {
    ctx.folder = folder
    const n = ctx.parts.length
    for (let k = 1; k < n && !ctx.artist; k++) { // artist on the left
      const left = ctx.parts.slice(0, k).join(longest)
      if (sameArtist(left, folder, ctx.cfg.articles)) {
        ctx.artist = left.trim()
        ctx.title = ctx.parts.slice(k).join(longest).trim()
      }
    }
    for (let k = n - 1; k > 0 && !ctx.artist; k--) { // artist on the right
      const right = ctx.parts.slice(k).join(longest)
      if (sameArtist(right, folder, ctx.cfg.articles)) {
        ctx.artist = right.trim()
        ctx.title = ctx.parts.slice(0, k).join(longest).trim()
      }
    }
  }

  // no help from the folder: "Artist - Title - Karaoke" shouldn't become "Artist-Title" / "Karaoke"
  if (!ctx.artist && ctx.cfg.artistOnLeft) {
    while (ctx.parts.length > 2 && isJunkSegment(ctx.parts[ctx.parts.length - 1])) ctx.parts.pop()
  }

  next()
})

m.set('clean parts', cleanParts([
  /^\d*\.?$/, // looks like a track number
  /^\W*$/, // all non-word chars
  /^[a-zA-Z]{2,6}[ -]?\d{1,}/i, // 2-6 letters followed by 1 or more digits
]))

// set title
m.set('set title', (ctx, next) => {
  // skip if already set
  if (ctx.title) return next()

  // @todo this assumes delimiter won't appear in title
  ctx.title = ctx.cfg.artistOnLeft ? ctx.parts.pop() : ctx.parts.shift()
  ctx.title = ctx.title.trim()
  next()
})

// set artist
m.set('set artist', (ctx, next) => {
  // skip if already set
  if (ctx.artist) return next()

  ctx.artist = ctx.parts.join(ctx.cfg.delimiter)
  ctx.artist = ctx.artist.trim()
  next()
})

// -----------
// post
// -----------

// remove any surrounding quotes
m.set('remove quotes', (ctx, next) => {
  ctx.artist = ctx.artist.replace(/^['"‘’“”](.*)['"‘’“”]$/, '$1')
  ctx.title = ctx.title.replace(/^['"‘’“”](.*)['"‘’“”]$/, '$1')
  next()
})

// some artist-specific tweaks
m.set('artist tweaks', (ctx, next) => {
  // Last, First [Middle] -> First [Middle] Last
  // Use negative lookahead to avoid matching when second part starts with an article (e.g., "Tyler, The Creator")
  const articles = Array.isArray(ctx.cfg.articles) ? ctx.cfg.articles.join(' |') + ' ' : ''
  const articleLookahead = articles ? `(?!${articles})` : ''
  const pattern = new RegExp(`^([\\w ]+), ${articleLookahead}(\\w+ ?\\w+)$`, 'i')
  // Baylor Lab: but not name suffixes ("Hank Williams, Jr" isn't "Jr Hank Williams"), and not when the
  // artist's folder is spelled the same way ("Shakira, Burna Boy" is two artists, not "Burna Boy Shakira")
  if (!/,\s*(?:jr|sr|ii|iii|iv)\.?$/i.test(ctx.artist) && !(ctx.folder && sameArtist(ctx.artist, ctx.folder, ctx.cfg.articles))) {
    ctx.artist = ctx.artist.replace(pattern, '$2 $1')
  }

  // featuring/feat/ft -> ft.
  ctx.artist = ctx.artist.replace(/ featuring /i, ' ft. ')
  ctx.artist = ctx.artist.replace(/ f(ea)?t\.? /i, ' ft. ')

  // Baylor Lab: featured artists go with the song, so "Maroon 5 ft. Cardi B" doesn't become its own artist:
  // Maroon 5 / "Girls Like You (ft. Cardi B)"
  const ft = ctx.artist.match(/^(.+?) ft\. (.+)$/)
  if (ft) {
    ctx.artist = ft[1].trim()
    if (!/\b(?:ft\.?|feat\.?|featuring)\s/i.test(ctx.title)) ctx.title = `${ctx.title} (ft. ${ft[2].trim()})`
  }
  ctx.title = ctx.title.replace(/([([]\s*)(?:feat\.?|featuring|ft)\s+/i, '$1ft. ')
  next()
})

// Baylor Lab: what's left of uploaders' clutter once the title is known
m.set('clean title', (ctx, next) => {
  let t = ctx.title
  const segs = t.split(/\s+[-–—]\s+/)
    .map(s => s.replace(/^(?:feat\.?|ft\.?|featuring)\s+(.+)$/i, '(ft. $1)')) // "That's All She Wrote - feat. Eminem"
  const keep = segs.filter(s => !isJunkSegment(s))
  if (keep.length) t = keep.map((s, i) => i && /^\(/.test(s) ? ' ' + s : (i ? ' - ' : '') + s).join('')

  const strip = (s, re) => {
    const r = s.replace(re, '').trim()
    return r || s
  }
  t = strip(t, /\s+with lyrics\b.*$/i) // "Gold with Lyrics On Screen", "... with Lyrics HD Vocal-Star Karaoke"
  t = strip(t, /\s*(?:[•|:–—-]\s*)?\bkaraoke(?: version| official)?\s*$/i) // "Hey Mickey KARAOKE", "Circles • KARAOKE"
  t = strip(t, /\s+HD$/)
  t = t.replace(/\s+[-–—•|]$/, '').replace(/ {2,}/g, ' ').trim()

  // a note after the artist belongs with the song: "Bruno Mars & Cardi B (Duet)", "OMD (Pretty in Pink)"
  const note = ctx.artist.match(/^(.+?)\s+\(([^()]+)\)$/)
  if (note) {
    ctx.artist = note[1].trim()
    if (!t.toLowerCase().includes(`(${note[2].toLowerCase()})`)) t += ` (${note[2].trim()})`
  }

  if (ctx.backingVocals && !/backing vocals/i.test(t)) t += ' (With Backing Vocals)'
  ctx.title = t

  const aSegs = ctx.artist.split(/\s+[-–—]\s+/) // "The Rolling Stones - karaoke video with lyrics"
  if (aSegs.length > 1 && aSegs.some(x => !isJunkSegment(x))) ctx.artist = aSegs.filter(x => !isJunkSegment(x)).join(' - ')
  ctx.artist = ctx.artist.replace(/\s+karaoke$/i, '').trim() || ctx.artist // "Tommy Tutone karaoke"
  next()
})

// Baylor Lab: leading articles stay where they are ("The Chicks", "A Home" rather than "Chicks, The",
// "Home, A"). Sorting already ignores them (see normalize below), and artist pictures need the real name.

// ---------
// normalize
// ---------
m.set('normalize artist', (ctx, next) => {
  // skip if already set
  if (ctx.artistNorm) return next()

  ctx.artistNorm = normalizeStr(ctx.artist, ctx.cfg.articles)
  next()
})

m.set('normalize title', (ctx, next) => {
  // skip if already set
  if (ctx.titleNorm) return next()

  ctx.titleNorm = normalizeStr(ctx.title, ctx.cfg.articles)
  next()
})

// ---------------------
// end middleware stack
// ---------------------

// clean left-to-right until a valid part is encountered (or only 2 parts left)
function cleanParts (patterns) {
  return function (ctx, next) {
    for (let i = 0; i < ctx.parts.length; i++) {
      if (patterns.some(exp => exp.test(ctx.parts[i].trim())) && ctx.parts.length > 2) {
        ctx.parts.shift()
        i--
      } else break
    }

    next()
  }
}

// Baylor Lab: a " - " piece of a name that's uploader clutter rather than part of the song
// ("Karaoke", "NOX Karaoke", "TheKaraokeDJ", "Karaoke-Lyrics", "HD", "SOKC-0136")
function isJunkSegment (s: string) {
  return /karaoke|\blyrics?\b|^\s*hd\s*$|^\s*[A-Z]{2,5}[ .-]?\d{2,6}\s*$|^\s*instrumental\s*$/i.test(s)
}

// Baylor Lab: the artist folder a file sits in (Artist/Artist - Title), without a stray " karaoke" or "[KaraMetal]"
function folderArtist (ctx) {
  if (!ctx.dir) return null
  const folder = ctx.dir.split(ctx.dirSep || '/').filter(Boolean).pop()
  if (!folder) return null
  return folder.replace(/^\s*\[[^[\]]*\]\s*/, '').replace(/\s+karaoke$/i, '').trim() || folder
}

function looseName (s: string, articles) {
  return normalizeStr(s.replace(/\s+karaoke$/i, ''), articles).toLowerCase().replace(/\s+/g, '')
}

// same artist, allowing for a featured artist after it ("Coldplay ft. Rihanna" is in Coldplay's folder)
function sameArtist (name: string, folder: string, articles) {
  const f = looseName(folder, articles)
  if (!f) return false
  if (looseName(name, articles) === f) return true
  const main = name.split(/\s+(?:feat\.?|ft\.?|featuring|f\/)\s+/i)[0]
  return main !== name && looseName(main, articles) === f
}

export function normalizeStr (str, articles) {
  str = removeArticles(str, articles)
    .normalize('NFKD') // also folds compatibility forms (full-width, ligatures)
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(?<=\S)\s*&\s*(?=\S)/g, ' and ') // normalize ampersand
    .replace(/[^\p{L}\p{N}\s\p{M}]/gu, '') // remove punctuation

  return str
}

function removeArticles (str, articles) {
  if (!Array.isArray(articles)) return str

  for (const article of articles) {
    const leading = new RegExp(`^${article} `, 'i')
    const trailing = new RegExp(`, ${article}$`, 'i')

    if (leading.test(str)) {
      str = str.replace(leading, '')
      continue // only replace one article per string
    } else if (trailing.test(str)) {
      str = str.replace(trailing, '')
      continue // only replace one article per string
    }
  }

  return str.trim()
}
