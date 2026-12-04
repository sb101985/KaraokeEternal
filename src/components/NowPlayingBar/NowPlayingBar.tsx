import { singersLabel } from 'lib/singersLabel'
// Baylor Lab: desktop now-playing bar (singer, song, progress, controls)
import React, { useEffect } from 'react'
import openPlayerWindow from 'lib/openPlayerWindow'
import { Link } from 'react-router'
import { ensureState } from 'redux-optimistic-ui'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { requestPause, requestPlay } from 'store/modules/status'
import getRoundRobinQueue from 'routes/Queue/selectors/getRoundRobinQueue'
import UserImage from 'components/UserImage/UserImage'
import NavIcon from 'components/NavIcon/NavIcon'
import PlaybackCtrl from 'components/Header/PlaybackCtrl/PlaybackCtrl'
import AmbientButton from 'components/AmbientMusic/AmbientButton'
import { openRequestSong } from 'components/RequestSong/openRequestSong'
import styles from './NowPlayingBar.css'

const fmt = (sec: number) => {
  if (!isFinite(sec) || sec < 0) sec = 0
  const s = Math.floor(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const NowPlayingBar = ({ ref }: { ref?: React.Ref<HTMLDivElement> }) => {
  const dispatch = useAppDispatch()
  const status = useAppSelector(state => state.status)
  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const userId = useAppSelector(state => state.user.userId)
  const isInRoom = useAppSelector(state => state.user.roomId !== null)
  const entities = useAppSelector(state => ensureState(state.queue).entities)
  const songs = useAppSelector(state => state.songs.entities)
  const artists = useAppSelector(state => state.artists.entities)
  const rr = useAppSelector(getRoundRobinQueue)

  const cur = !status.isAtQueueEnd ? entities[status.queueId] : undefined
  const curItem = cur && !cur.isOptimistic ? cur : undefined
  const curSong = curItem ? songs[curItem.songId] : undefined
  const curArtist = curSong ? artists[curSong.artistId]?.name : ''

  const idx = rr.result.indexOf(status.queueId)
  // before the first song, the first in line; after that, whatever comes after the last song
  // played (nothing at the end of the queue, rather than a song that's already been sung)
  const nextId = idx === -1 ? rr.result[0] : rr.result[idx + 1]
  const next = nextId !== undefined ? rr.entities[nextId] : undefined
  const nextSong = next && !next.isOptimistic ? songs[next.songId] : undefined

  const canControl = isAdmin || (!!curItem && curItem.userId === userId)
  const duration = curSong?.duration ?? 0
  const pct = duration ? Math.min(100, (status.position / duration) * 100) : 0

  // Space = play/pause for whoever may control playback
  useEffect(() => {
    if (!canControl || !status.isPlayerPresent) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key !== ' ' || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.isContentEditable))) return
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      dispatch(status.isPlaying ? requestPause() : requestPlay())
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canControl, status.isPlayerPresent, status.isPlaying, dispatch])

  return (
    <div className={styles.bar} ref={ref}>
      <div className={styles.now}>
        {isAdmin && (
          <>
            <AmbientButton />
            <span className={styles.divider} aria-hidden='true' />
          </>
        )}
        {curItem && curSong
          ? (
              <>
                <UserImage
                  userId={curItem.userId}
                  dateUpdated={curItem.userDateUpdated}
                  name={curItem.userDisplayName}
                  className={styles.avatar}
                />
                <div className={styles.text}>
                  <div className={styles.title}>{curSong.title}</div>
                  <div className={styles.sub}>
                    {curArtist}
                    <span className={styles.dot}>·</span>
                    <span className={styles.singer}>{singersLabel(curItem)}</span>
                  </div>
                </div>
              </>
            )
          : (
              <div className={styles.text}>
                <div className={styles.idle}>
                  {!status.isPlayerPresent ? 'The player isn’t open' : status.ambientBlocked ? '♪ Click the player screen to start the music' : status.ambientNow ? `♪ ${status.ambientNow}` : 'Nothing playing'}
                </div>
                <div className={styles.sub}>
                  {nextSong && next && !next.isOptimistic
                    ? (
                        <>
                          {'Up next: '}
                          {nextSong.title}
                          <span className={styles.dot}>·</span>
                          <span className={styles.singer}>{singersLabel(next)}</span>
                        </>
                      )
                    : 'The queue is empty'}
                </div>
              </div>
            )}
      </div>

      <div className={styles.center}>
        {status.isPlayerPresent && canControl && <PlaybackCtrl variant='bar' part='transport' />}
        {!status.isPlayerPresent && isAdmin && isInRoom && (
          <Link to='/player' target='_blank' onClick={openPlayerWindow} className={styles.openPlayer}>
            <NavIcon name='player' size={18} />
            Open the player
          </Link>
        )}
        {status.isPlayerPresent && (
          <div className={styles.timeline}>
            <span>{curItem ? fmt(status.position) : '–:––'}</span>
            <div className={styles.track}><div className={styles.fill} style={{ width: pct + '%' }} /></div>
            <span>{curItem ? fmt(duration) : '–:––'}</span>
          </div>
        )}
        {!status.isPlayerPresent && !isAdmin && <span className={styles.waiting}>Waiting for the player to open</span>}
      </div>

      <div className={styles.right}>
        {status.isPlayerPresent && canControl && <PlaybackCtrl variant='bar' part='extras' />}
        <span className={styles.divider} aria-hidden='true' />
        <button
          type='button'
          className={styles.request}
          onClick={() => openRequestSong()}
          title='Can’t find a song? Request it and Singarr looks for a karaoke version online and adds it to the library.'
        >
          <NavIcon name='mic' size={18} />
          <span>Request a song</span>
        </button>
      </div>
    </div>
  )
}

export default NowPlayingBar
