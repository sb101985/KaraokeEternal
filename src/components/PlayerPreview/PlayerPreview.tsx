// Baylor Lab: a small live copy of the player screen above the queue (admins only, since only admins
// can load media). It plays the same song muted, kept in step with the position the player reports,
// and mirrors the intro card, idle and background-music screens. Nothing it does reaches the player.
import React, { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import CDGraphics from 'cdgraphics'
import { ensureState } from 'redux-optimistic-ui'
import { useAppSelector } from 'store/hooks'
import HttpApi from 'lib/HttpApi'
import { singersLabel } from 'lib/singersLabel'
import NavIcon from 'components/NavIcon/NavIcon'
import UserImage from 'components/UserImage/UserImage'
import Logo from 'components/Logo/Logo'
import type { StatusState } from 'store/modules/status'
import type { QueueItem } from 'shared/types'
import styles from './PlayerPreview.css'

const api = new HttpApi('media')
const HIDDEN_KEY = 'bl.playerPreviewHidden'

// the player reports its position about once a second; between reports we count forward ourselves,
// but never too far past the last one (a stalled player shouldn't run away from us)
const MAX_EXTRAPOLATE = 2.5
const HARD_SEEK = 1 // s off: jump
const SOFT_SYNC = 0.15 // s off: nudge the playback rate

const fmt = (s: number) => {
  const t = Math.max(0, Math.floor(s))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

const readHidden = () => {
  try {
    return localStorage.getItem(HIDDEN_KEY) === '1'
  } catch {
    return false
  }
}

type Clock = { pos: number, at: number, running: boolean }

const estimate = (c: Clock) => c.running
  ? c.pos + Math.min(MAX_EXTRAPOLATE, (performance.now() - c.at) / 1000)
  : c.pos

/* ------------------------------------------------------------------------- */

const VideoLayer = ({ mediaId, clock }: { mediaId: number, clock: React.RefObject<Clock> }) => {
  const ref = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.muted = true
    v.defaultMuted = true
    v.src = `${document.baseURI}api/media/${mediaId}?type=video`
    v.load()

    const sync = () => {
      if (v.readyState < 1) return
      const c = clock.current
      const target = estimate(c)

      if (!c.running) {
        if (!v.paused) v.pause()
        v.playbackRate = 1
        if (Math.abs(v.currentTime - target) > 0.3) v.currentTime = target
        return
      }

      const diff = v.currentTime - target
      if (Math.abs(diff) > HARD_SEEK) {
        v.playbackRate = 1
        v.currentTime = target + 0.1 // seeking takes a moment
      } else if (Math.abs(diff) > SOFT_SYNC) {
        v.playbackRate = diff > 0 ? 0.92 : 1.08
      } else {
        v.playbackRate = 1
      }

      if (v.paused) v.play().catch(() => {})
    }

    const t = setInterval(sync, 250)
    v.addEventListener('loadedmetadata', sync)

    return () => {
      clearInterval(t)
      v.removeEventListener('loadedmetadata', sync)
      v.pause()
      v.removeAttribute('src')
      v.load() // stop the download
    }
  }, [mediaId, clock])

  return <video ref={ref} className={styles.video} muted playsInline preload='auto' disablePictureInPicture />
}

const CDGLayer = ({ mediaId, clock }: { mediaId: number, clock: React.RefObject<Clock> }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [bg, setBg] = useState('rgb(0,0,0)')

  useEffect(() => {
    let cdg: CDGraphics | null = null
    let frameId = 0
    let lastBg = ''
    let cancelled = false
    const ctx = canvasRef.current?.getContext('2d')

    const draw = () => {
      frameId = requestAnimationFrame(draw)
      if (!cdg || !ctx) return
      const frame = cdg.render(Math.max(0, estimate(clock.current)))
      if (!frame.isChanged) return
      ctx.putImageData(frame.imageData, 0, 0)
      const [r, g, b] = frame.backgroundRGBA
      const css = `rgb(${r},${g},${b})`
      if (css !== lastBg) {
        lastBg = css
        setBg(css)
      }
    }

    api.get(`/${mediaId}?type=cdg`)
      .then(res => (res instanceof Response ? res.arrayBuffer() : null))
      .then((buf) => {
        if (cancelled || !buf) return
        cdg = new CDGraphics(buf)
        draw()
        return
      })
      .catch(() => {})

    return () => {
      cancelled = true
      cancelAnimationFrame(frameId)
    }
  }, [mediaId, clock])

  return (
    <div className={styles.cdg} style={{ background: bg }}>
      <canvas ref={canvasRef} width={300} height={216} />
    </div>
  )
}

/* ------------------------------------------------------------------------- */

const PlayerPreview = ({ docked = false }: { docked?: boolean }) => {
  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const status = useAppSelector(state => state.status) as StatusState
  const queue = useAppSelector(state => ensureState(state.queue))
  const songs = useAppSelector(state => state.songs.entities)
  const artists = useAppSelector(state => state.artists.entities)
  const [hidden, setHidden] = useState(readHidden)

  const entry = status.queueId !== -1 && !status.isAtQueueEnd ? queue.entities[status.queueId] : undefined
  const queueItem = entry && !entry.isOptimistic ? entry as QueueItem : undefined
  const song = queueItem ? songs[queueItem.songId] : undefined
  const artist = song ? artists[song.artistId]?.name : ''
  const isIntro = !!status.isIntro && !!queueItem
  const isRunning = !!queueItem && status.isPlaying && !isIntro && !status.isErrored

  // the player's clock as last reported; every status (even an unchanged position) restarts the count
  const clockRef = useRef<Clock>({ pos: 0, at: 0, running: false })
  const [pos, setPos] = useState(0)
  useEffect(() => {
    clockRef.current = { pos: status.position || 0, at: performance.now(), running: isRunning }
    setPos(clockRef.current.pos)
  }, [status, isRunning])

  // keep the time and progress bar moving between reports
  useEffect(() => {
    if (!isRunning || hidden) return
    const t = setInterval(() => setPos(estimate(clockRef.current)), 500)
    return () => clearInterval(t)
  }, [isRunning, hidden])

  const toggle = () => {
    setHidden((h) => {
      try {
        localStorage.setItem(HIDDEN_KEY, h ? '0' : '1')
      } catch { /* storage unavailable */ }
      return !h
    })
  }

  if (!isAdmin) return null

  if (hidden) {
    return (
      <button type='button' className={clsx(styles.showBar, docked && styles.docked)} onClick={toggle}>
        <NavIcon name='player' size={18} />
        Show player preview
      </button>
    )
  }

  const duration = song?.duration ?? 0
  const pct = duration ? Math.min(100, (pos / duration) * 100) : 0
  const nextItem = queue.entities[queue.result[queue.result.indexOf(status.queueId) + 1]]
  const hasUpcoming = status.isAtQueueEnd ? !!nextItem : queue.result.length > 0

  let screen: React.ReactNode
  let media: React.ReactNode = null

  if (!status.isPlayerPresent) {
    screen = (
      <div className={styles.message}>
        <NavIcon name='player' size={28} />
        <strong>The player isn’t open</strong>
        <a href={`${document.baseURI}player`} target='_blank' rel='noreferrer'>Open the player</a>
      </div>
    )
  } else if (isIntro) {
    screen = (
      <div className={styles.intro}>
        <span className={styles.introLabel}>Up next</span>
        <UserImage
          userId={queueItem.userId}
          dateUpdated={queueItem.userDateUpdated}
          name={queueItem.userDisplayName}
          className={styles.introAvatar}
        />
        <span className={styles.introSinger}>{singersLabel(queueItem)}</span>
        <span className={styles.introSong}>
          {song?.title}
          {artist && <span>{artist}</span>}
        </span>
      </div>
    )
  } else if (queueItem && status.isErrored) {
    screen = (
      <div className={styles.message}>
        <strong>This song couldn’t be played</strong>
        <span>Skip to the next song to keep going.</span>
      </div>
    )
  } else if (queueItem) {
    media = queueItem.mediaType === 'mp4'
      ? <VideoLayer key={queueItem.queueId} mediaId={queueItem.mediaId} clock={clockRef} />
      : <CDGLayer key={queueItem.queueId} mediaId={queueItem.mediaId} clock={clockRef} />
  } else if (status.ambientNow) {
    screen = (
      <div className={styles.message}>
        <span className={styles.note}>♪</span>
        <strong>Background music</strong>
        <span className={styles.ambient}>{status.ambientNow}</span>
      </div>
    )
  } else if (hasUpcoming) {
    screen = (
      <div className={styles.message}>
        <span className={styles.playCircle}><NavIcon name='play' size={22} /></span>
        <strong>Ready to start the show</strong>
      </div>
    )
  } else {
    screen = (
      <div className={styles.idle}>
        <Logo className={styles.idleLogo} />
        <span>The stage is open</span>
      </div>
    )
  }

  return (
    <div className={clsx(styles.wrap, docked && styles.docked)}>
      <div className={styles.screen} aria-label='Player preview'>
        {media}
        {screen}

        {queueItem && !isIntro && !status.isErrored && !status.isPlaying && (
          <div className={styles.paused}><NavIcon name='pause' size={26} /></div>
        )}

        {status.isPlayerPresent && status.ambientBlocked && (
          <span className={styles.chip}>Player needs a click to start the sound</span>
        )}

        {queueItem && !isIntro && duration > 0 && (
          <div className={styles.progress}>
            <span className={styles.time}>{`${fmt(pos)} / ${fmt(duration)}`}</span>
            <span className={styles.track}><span style={{ width: `${pct}%` }} /></span>
          </div>
        )}

        <button type='button' className={styles.hide} onClick={toggle} aria-label='Hide the player preview' title='Hide the player preview'>
          <svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'>
            <path d='M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2.5 12S6 19 12 19a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2' />
          </svg>
        </button>
      </div>
    </div>
  )
}

export default PlayerPreview
