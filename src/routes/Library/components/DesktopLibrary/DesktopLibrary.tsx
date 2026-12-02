// Baylor Lab: desktop library — artists on the left, a song table in the middle (queue is docked on the right)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { List, type ListImperativeAPI, type RowComponentProps } from 'react-window'
import { ensureState } from 'redux-optimistic-ui'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { setFilterStr, resetFilterStr } from '../../modules/library'
import getSearchResults from '../../selectors/getSearchResults'
import getSongsStatus from '../../selectors/getSongsStatus'
import getArtistIndex from '../../selectors/getArtistIndex'
import { queueSong } from 'routes/Queue/modules/queue'
import { toggleSongStarred } from 'store/modules/userStars'
import { showSongInfo } from 'store/modules/songInfo'
import ArtistAvatar from 'components/ArtistAvatar/ArtistAvatar'
import ContextMenu, { type MenuItem } from 'components/ContextMenu/ContextMenu'
import NavIcon from 'components/NavIcon/NavIcon'
import { openQueueSinger } from 'components/QueueSinger/openQueueSinger'
import { openRequestSong } from 'components/RequestSong/openRequestSong'
import { openShortcuts } from './openShortcuts'
import styles from './DesktopLibrary.css'

const ARTIST_ROW = 44
const SONG_ROW = 44
const VIEW_KEY = 'bl-library-view'

type View = { kind: 'all' } | { kind: 'starred' } | { kind: 'artist', artistId: number }
type SortKey = 'title' | 'artist' | 'duration' | 'stars' | null
type Scope = 'both' | 'title' | 'artist'
const SCOPE_KEY = 'bl-search-scope'

// accent/punctuation-insensitive text for the Songs-only / Artists-only searches
const fold = (str: string) => str.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/\s+&\s+/g, ' and ').replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim()

const fmtTime = (sec: number) => {
  if (!sec || !isFinite(sec)) return ''
  const s = Math.round(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// react-window throws on an index outside the (possibly not yet rendered) list
const safeScroll = (list: ListImperativeAPI | null, index: number, align: 'start' | 'smart') => {
  try {
    list?.scrollToRow({ index, align })
  } catch { /* list not ready */ }
}

const loadView = (): View => {
  try {
    const v = JSON.parse(sessionStorage.getItem(VIEW_KEY) || 'null')
    if (v && (v.kind === 'all' || v.kind === 'starred' || (v.kind === 'artist' && typeof v.artistId === 'number'))) return v
  } catch { /* ignore */ }
  return { kind: 'all' }
}

// ------------------------------------------------------------------ artist sidebar row
interface ArtistRowProps {
  ids: number[]
  entities: Record<number, { name: string, songIds: number[] }>
  selectedId: number | null
  upcomingArtists: Set<number>
  onPick: (id: number) => void
}

const ArtistRow = ({ index, style, ids, entities, selectedId, upcomingArtists, onPick }: RowComponentProps<ArtistRowProps>) => {
  const id = ids[index]
  const a = entities[id]
  if (!a) return null
  return (
    <div style={style} className={styles.artistRowWrap}>
      <button
        type='button'
        className={clsx(styles.artistRow, id === selectedId && styles.selected)}
        onClick={() => onPick(id)}
        title={a.name}
      >
        <ArtistAvatar name={a.name} size={30} />
        <span className={clsx(styles.artistName, upcomingArtists.has(id) && styles.queuedText)}>{a.name}</span>
        <span className={styles.count}>{a.songIds.length}</span>
      </button>
    </div>
  )
}

// ------------------------------------------------------------------ song table row
interface SongRowProps {
  ids: number[]
  songs: Record<number, { songId: number, title: string, artistId: number, duration: number }>
  artists: Record<number, { name: string }>
  starred: Set<number>
  starCounts: Record<number, number>
  played: Set<number>
  upcoming: Set<number>
  current: number | undefined
  cursor: number
  showRequest: boolean
  query: string
  onSelect: (i: number) => void
  onQueue: (songId: number) => void
  onStar: (songId: number) => void
  onMenu: (e: React.MouseEvent, i: number) => void
}

const SongRow = ({
  index, style, ids, songs, artists, starred, starCounts, played, upcoming, current, cursor,
  showRequest, query, onSelect, onQueue, onStar, onMenu,
}: RowComponentProps<SongRowProps>) => {
  if (index === ids.length) {
    if (!showRequest) return null
    return (
      <div style={style} className={styles.requestRow}>
        <span>
          <strong>{ids.length ? 'Not the one you want?' : 'Not in the library yet.'}</strong>
          {' '}
          We’ll find a karaoke version online and add it, usually in a few minutes.
        </span>
        <button type='button' onClick={() => openRequestSong({ title: query })}>Request a song</button>
      </div>
    )
  }

  const songId = ids[index]
  const song = songs[songId]
  if (!song) return null
  const isCurrent = current === songId
  const isQueued = upcoming.has(songId)
  const isStarred = starred.has(songId)

  return (
    <div
      style={style}
      className={clsx(styles.songRow, index === cursor && styles.cursor, played.has(songId) && styles.played)}
      onClick={() => onSelect(index)}
      onDoubleClick={() => !isQueued && !isCurrent && onQueue(songId)}
      onContextMenu={e => onMenu(e, index)}
      role='row'
      aria-selected={index === cursor}
    >
      <span className={styles.cState}>
        {isCurrent
          ? <span className={styles.badgeNow}>Now</span>
          : isQueued
            ? <span className={styles.badgeQueued}>Queued</span>
            : (
                <button
                  type='button'
                  className={styles.addBtn}
                  onClick={(e) => {
                    e.stopPropagation()
                    onQueue(songId)
                  }}
                  title='Add to queue'
                  aria-label='Add to queue'
                >
                  <NavIcon name='plus' size={16} />
                </button>
              )}
      </span>
      <span className={clsx(styles.cTitle, (isQueued || isCurrent) && styles.queuedText)}>{song.title}</span>
      <span className={styles.cArtist}>{artists[song.artistId]?.name}</span>
      <span className={styles.cTime}>{fmtTime(song.duration)}</span>
      <span className={styles.cStar}>
        <button
          type='button'
          className={clsx(styles.starBtn, isStarred && styles.starOn)}
          onClick={(e) => {
            e.stopPropagation()
            onStar(songId)
          }}
          title={isStarred ? 'Unstar' : 'Star'}
          aria-label={isStarred ? 'Unstar' : 'Star'}
          aria-pressed={isStarred}
        >
          <svg viewBox='0 0 24 24' width='15' height='15' aria-hidden='true'>
            <path d='m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z' />
          </svg>
          {starCounts[songId] ? <span>{starCounts[songId]}</span> : null}
        </button>
      </span>
    </div>
  )
}

// ------------------------------------------------------------------ main
const DesktopLibrary = () => {
  const dispatch = useAppDispatch()
  const ui = useAppSelector(state => state.ui)
  const artists = useAppSelector(state => state.artists)
  const index = useAppSelector(getArtistIndex) // collaborations listed under each artist
  const songs = useAppSelector(state => state.songs)
  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const filterStr = useAppSelector(state => state.library.filterStr)
  const starredSongs = useAppSelector(state => ensureState(state.userStars).starredSongs)
  const starCounts = useAppSelector(state => state.starCounts.songs)
  const { songsResult } = useAppSelector(getSearchResults)
  const { played, upcoming, current } = useAppSelector(getSongsStatus)

  const [view, setView] = useState<View>(loadView)
  const [artistFilter, setArtistFilter] = useState('')
  const [sort, setSort] = useState<{ key: SortKey, dir: 1 | -1 }>({ key: null, dir: 1 })
  const [cursor, setCursor] = useState(-1)
  const [menu, setMenu] = useState<{ x: number, y: number, index: number } | null>(null)
  const [search, setSearch] = useState(filterStr)
  const [scope, setScope] = useState<Scope>(() => {
    try {
      const v = localStorage.getItem(SCOPE_KEY)
      return v === 'title' || v === 'artist' ? v : 'both'
    } catch {
      return 'both'
    }
  })
  const chooseScope = (v: Scope) => {
    setScope(v)
    try {
      localStorage.setItem(SCOPE_KEY, v)
    } catch { /* ignore */ }
  }
  const searchRef = useRef<HTMLInputElement>(null)
  const tableRef = useRef<ListImperativeAPI | null>(null)
  const artistListRef = useRef<ListImperativeAPI | null>(null)

  const query = filterStr.trim()
  const isSearching = query.length > 0
  const starredSet = useMemo(() => new Set(starredSongs), [starredSongs])

  const selectView = (v: View) => {
    setView(v)
    setCursor(-1)
    setSort({ key: null, dir: 1 })
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify(v))
    } catch { /* ignore */ }
    if (isSearching) {
      setSearch('')
      dispatch(resetFilterStr())
    }
  }

  // artists in a queued state (for the sidebar highlight)
  const upcomingArtists = useMemo(() => {
    const set = new Set<number>()
    const add = (songId: number) => {
      const s = songs.entities[songId]
      if (s) (index.membersOf[s.artistId] ?? [s.artistId]).forEach(a => set.add(a))
    }
    upcoming.forEach(add)
    if (current !== undefined) add(current)
    return set
  }, [upcoming, current, songs.entities, index])

  const artistIds = useMemo(() => {
    const f = artistFilter.trim().toLowerCase()
    return f ? index.result.filter(id => index.entities[id]?.name.toLowerCase().includes(f)) : index.result
  }, [index, artistFilter])

  // folded once per library load, not on every keystroke (18k songs)
  const foldedTitles = useMemo(() => new Map(songs.result.map(id => [id, fold(songs.entities[id]?.title ?? '')])), [songs])
  const foldedArtists = useMemo(() => {
    const byArtist = new Map(artists.result.map(id => [id, fold(artists.entities[id].name)]))
    return new Map(songs.result.map(id => [id, byArtist.get(songs.entities[id]?.artistId) ?? '']))
  }, [songs, artists])

  // songs for the middle pane
  const baseIds = useMemo(() => {
    if (isSearching && scope === 'both') return songsResult
    if (isSearching) {
      // Songs only / Artists only: every word must appear; matches at the start first
      const words = fold(query).split(' ').filter(Boolean)
      const hits: { id: number, rank: number }[] = []
      const folded = scope === 'title' ? foldedTitles : foldedArtists
      songs.result.forEach((id) => {
        const text = folded.get(id) ?? ''
        if (!words.every(w => text.includes(w))) return
        const q = words.join(' ')
        hits.push({ id, rank: text === q ? 0 : text.startsWith(q) ? 1 : text.includes(' ' + words[0]) ? 2 : 3 })
      })
      return hits.sort((a, b) => a.rank - b.rank).map(h => h.id)
    }
    if (view.kind === 'starred') return starredSongs.filter(id => songs.entities[id])
    if (view.kind === 'artist') return index.entities[view.artistId]?.songIds ?? []
    // all songs: artist order, then title
    const out: number[] = []
    artists.result.forEach(aid => artists.entities[aid].songIds.forEach(id => out.push(id)))
    return out
  }, [isSearching, scope, query, songsResult, view, starredSongs, songs, artists, index, foldedTitles, foldedArtists])

  const ids = useMemo(() => {
    if (!sort.key) return baseIds
    const name = (id: number) => artists.entities[songs.entities[id]?.artistId]?.name ?? ''
    const val = (id: number): string | number => {
      const s = songs.entities[id]
      if (sort.key === 'title') return s?.title ?? ''
      if (sort.key === 'artist') return name(id)
      if (sort.key === 'duration') return s?.duration ?? 0
      return starCounts[id] ?? 0
    }
    return [...baseIds].sort((a, b) => {
      const va = val(a)
      const vb = val(b)
      const c = typeof va === 'number' ? va - (vb as number) : va.localeCompare(vb as string, undefined, { sensitivity: 'base', numeric: true })
      return c * sort.dir || (songs.entities[a]?.title ?? '').localeCompare(songs.entities[b]?.title ?? '')
    })
  }, [baseIds, sort, songs.entities, artists.entities, starCounts])

  // a new search starts in best-match order (a column sort from before would bury the matches)
  const [prevQuery, setPrevQuery] = useState(query)
  if (prevQuery !== query) {
    setPrevQuery(query)
    if (query && sort.key) setSort({ key: null, dir: 1 })
  }

  const showRequest = isSearching
  const rowCount = ids.length + (showRequest ? 1 : 0)

  // reset the cursor when the list changes
  const [prevBase, setPrevBase] = useState(baseIds)
  if (prevBase !== baseIds) {
    setPrevBase(baseIds)
    setCursor(-1)
  }
  useEffect(() => {
    if (baseIds.length) safeScroll(tableRef.current, 0, 'start')
  }, [baseIds])

  // keep the selected artist in view
  useEffect(() => {
    if (view.kind !== 'artist') return
    const i = artistIds.indexOf(view.artistId)
    if (i >= 0) safeScroll(artistListRef.current, i, 'smart')
  }, [view, artistIds])

  const queue = useCallback((songId: number) => {
    if (isAdmin) openQueueSinger({ songId })
    else dispatch(queueSong(songId))
  }, [dispatch, isAdmin])

  const star = useCallback((songId: number) => dispatch(toggleSongStarred(songId)), [dispatch])

  const moveCursor = useCallback((i: number) => {
    const n = Math.max(0, Math.min(ids.length - 1, i))
    if (!ids.length) return
    setCursor(n)
    safeScroll(tableRef.current, n, 'smart')
  }, [ids.length])

  const openMenuFor = useCallback((x: number, y: number, index: number) => {
    setCursor(index)
    setMenu({ x, y, index })
  }, [])

  const onRowMenu = useCallback((e: React.MouseEvent, index: number) => {
    e.preventDefault()
    openMenuFor(e.clientX, e.clientY, index)
  }, [openMenuFor])

  const menuItems = (row: number): MenuItem[] => {
    const songId = ids[row]
    const song = songs.entities[songId]
    if (!song) return []
    const busy = upcoming.has(songId) || current === songId
    const artistName = artists.entities[song.artistId]?.name ?? ''
    return [
      { label: isAdmin ? 'Add to queue…' : 'Add to queue', hint: 'Enter', disabled: busy, onSelect: () => queue(songId) },
      ...(isAdmin ? [{ label: 'Add to queue for me', disabled: busy, onSelect: () => dispatch(queueSong(songId)) }] : []),
      { label: isAdmin ? 'Add as a duet…' : 'Sing it as a duet…', disabled: busy, onSelect: () => openQueueSinger({ songId, duet: true }) },
      { label: starredSet.has(songId) ? 'Unstar' : 'Star', hint: 'S', onSelect: () => star(songId) },
      { label: '', separator: true },
      ...(index.membersOf[song.artistId] ?? [song.artistId]).map(aid => ({
        label: `Show all by ${index.entities[aid]?.name ?? artistName}`,
        onSelect: () => selectView({ kind: 'artist', artistId: aid }),
      })),
      { label: 'Request a different version…', onSelect: () => openRequestSong({ artist: artistName, title: song.title, version: true }) },
      ...(isAdmin ? [{ label: 'Song info', hint: 'I', onSelect: () => dispatch(showSongInfo(songId)) }] : []),
    ]
  }

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (menu || document.querySelector('[role="dialog"], dialog[open]')) return
      const t = e.target as HTMLElement
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)

      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
        return
      }
      if (e.key === '?' && !typing) {
        e.preventDefault()
        openShortcuts()
        return
      }
      if (typing && t !== searchRef.current) return
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        moveCursor(cursor + 1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        moveCursor(cursor - 1)
      } else if (e.key === 'PageDown') {
        e.preventDefault()
        moveCursor(cursor + 10)
      } else if (e.key === 'PageUp') {
        e.preventDefault()
        moveCursor(cursor - 10)
      } else if (e.key === 'Enter' && cursor >= 0 && ids[cursor] !== undefined) {
        e.preventDefault()
        const id = ids[cursor]
        if (!upcoming.has(id) && current !== id) queue(id)
      } else if (e.key === 'Escape') {
        if (isSearching) {
          setSearch('')
          dispatch(resetFilterStr())
        }
        searchRef.current?.blur()
      } else if (!typing && cursor >= 0 && ids[cursor] !== undefined) {
        if (e.key.toLowerCase() === 's') star(ids[cursor])
        else if (e.key.toLowerCase() === 'i' && isAdmin) dispatch(showSongInfo(ids[cursor]))
        else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault()
          const row = document.querySelector(`.${styles.cursor}`)?.getBoundingClientRect()
          openMenuFor(row ? row.left + 80 : 300, row ? row.bottom : 300, cursor)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu, cursor, ids, moveCursor, queue, star, isAdmin, isSearching, dispatch, upcoming, current, openMenuFor])

  const onSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value)
    dispatch(setFilterStr(e.target.value))
  }

  const headerTitle = isSearching
    ? `Results for “${query}”`
    : view.kind === 'starred'
      ? 'Starred'
      : view.kind === 'artist'
        ? index.entities[view.artistId]?.name ?? 'Artist'
        : 'All songs'

  const sortBy = (key: Exclude<SortKey, null>) => setSort(s => (s.key === key ? (s.dir === 1 ? { key, dir: -1 } : { key: null, dir: 1 }) : { key, dir: 1 }))
  const sortMark = (key: SortKey) => (sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '')

  return (
    <div
      className={styles.container}
      style={{ top: ui.headerHeight, bottom: ui.footerHeight }}
    >
      {/* ---------------- artists */}
      <aside className={styles.sidebar} aria-label='Artists'>
        <div className={styles.sideTop}>
          <button type='button' className={clsx(styles.sideItem, !isSearching && view.kind === 'all' && styles.selected)} onClick={() => selectView({ kind: 'all' })}>
            <NavIcon name='library' size={18} />
            <span>All songs</span>
            <span className={styles.count}>{songs.result.length.toLocaleString()}</span>
          </button>
          <button type='button' className={clsx(styles.sideItem, !isSearching && view.kind === 'starred' && styles.selected)} onClick={() => selectView({ kind: 'starred' })}>
            <NavIcon name='star' size={18} />
            <span>Starred</span>
            <span className={styles.count}>{starredSongs.length}</span>
          </button>
          <div className={styles.sideHeading}>
            <span>Artists</span>
            <span className={styles.countPlain}>{index.result.length.toLocaleString()}</span>
          </div>
          <input
            type='search'
            className={styles.artistFilter}
            placeholder='Filter artists'
            value={artistFilter}
            onChange={e => setArtistFilter(e.target.value)}
          />
        </div>
        <div className={styles.listWrap}>
          <List
            listRef={(r) => {
              artistListRef.current = r
            }}
            rowComponent={ArtistRow}
            rowCount={artistIds.length}
            rowHeight={ARTIST_ROW}
            overscanCount={8}
            rowProps={{
              ids: artistIds,
              entities: index.entities,
              selectedId: !isSearching && view.kind === 'artist' ? view.artistId : null,
              upcomingArtists,
              onPick: (id: number) => selectView({ kind: 'artist', artistId: id }),
            }}
            style={{ height: '100%' }}
          />
        </div>
      </aside>

      {/* ---------------- songs */}
      <section className={styles.main} aria-label='Songs'>
        <div className={styles.toolbar}>
          <div className={styles.searchBox}>
            <NavIcon name='search' size={18} />
            <input
              ref={searchRef}
              type='search'
              placeholder={scope === 'title' ? 'Search song titles' : scope === 'artist' ? 'Search artists' : 'Search songs and artists'}
              value={search}
              onChange={onSearchChange}
              aria-label='Search songs and artists'
            />
            {search
              ? (
                  <button
                    type='button'
                    className={styles.clear}
                    onClick={() => {
                      setSearch('')
                      dispatch(resetFilterStr())
                    }}
                    aria-label='Clear search'
                  >
                    ×
                  </button>
                )
              : <kbd className={styles.kbd}>/</kbd>}
          </div>
          <div className={styles.scope} role='radiogroup' aria-label='Search in'>
            {([['both', 'Songs & artists'], ['title', 'Song titles'], ['artist', 'Artists']] as [Scope, string][]).map(([v, label]) => (
              <button
                key={v}
                type='button'
                role='radio'
                aria-checked={scope === v}
                className={clsx(scope === v && styles.scopeOn)}
                onClick={() => {
                  chooseScope(v)
                  searchRef.current?.focus()
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button type='button' className={styles.helpBtn} onClick={openShortcuts} title='Keyboard shortcuts (?)'>
            <NavIcon name='keyboard' size={18} />
          </button>
        </div>

        <div className={clsx(styles.titleRow, view.kind === 'artist' && !isSearching && styles.hero)}>
          {view.kind === 'artist' && !isSearching && <ArtistAvatar name={headerTitle} size={132} big className={styles.heroAvatar} />}
          <div>
            {view.kind === 'artist' && !isSearching && <div className={styles.kicker}>Artist</div>}
            <h2>{headerTitle}</h2>
            <span>
              {ids.length.toLocaleString()}
              {ids.length === 1 ? ' song' : ' songs'}
              {' · double-click or press Enter to add to the queue · right-click for more'}
            </span>
          </div>
        </div>

        <div className={styles.tableHead} role='row'>
          <span className={styles.cState} />
          <button type='button' className={styles.cTitle} onClick={() => sortBy('title')}>{'Title' + sortMark('title')}</button>
          <button type='button' className={styles.cArtist} onClick={() => sortBy('artist')}>{'Artist' + sortMark('artist')}</button>
          <button type='button' className={styles.cTime} onClick={() => sortBy('duration')}>{'Length' + sortMark('duration')}</button>
          <button type='button' className={styles.cStar} onClick={() => sortBy('stars')} title='Sort by stars'>{'★' + sortMark('stars')}</button>
        </div>

        <div className={styles.listWrap} role='table'>
          <List
            listRef={(r) => {
              tableRef.current = r
            }}
            rowComponent={SongRow}
            rowCount={rowCount}
            rowHeight={i => (i === ids.length ? 72 : SONG_ROW)}
            overscanCount={12}
            rowProps={{
              ids,
              songs: songs.entities,
              artists: artists.entities,
              starred: starredSet,
              starCounts,
              played,
              upcoming,
              current,
              cursor,
              showRequest,
              query,
              onSelect: setCursor,
              onQueue: queue,
              onStar: star,
              onMenu: onRowMenu,
            }}
            style={{ height: '100%' }}
          />
          {!isSearching && ids.length === 0 && (
            <div className={styles.empty}>
              {view.kind === 'starred' ? 'Star songs to keep them here.' : 'No songs.'}
            </div>
          )}
        </div>
      </section>

      {menu && ids[menu.index] !== undefined && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          title={songs.entities[ids[menu.index]]?.title}
          items={menuItems(menu.index)}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  )
}

export default DesktopLibrary
