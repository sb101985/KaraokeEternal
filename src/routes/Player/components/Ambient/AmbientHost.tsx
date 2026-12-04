// Baylor Lab: background music when nobody's singing (from Singarr's mix of popular songs in
// the music library, converted as it plays). Fades out when a song starts.
import { useEffect, useRef } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { playerStatus, playerUpdate, saveExtras } from '../../modules/player'
import socket from 'lib/socket'

interface Track { id: number, artist: string, title: string, year?: number }

const FADE_MS = 1800
// songs start this quiet and fade up. Not 0: Firefox lets silent media start without a click, then
// pauses it the moment the volume goes up, so music looked like it was playing when it wasn't.
// Starting audibly makes the browser refuse up front, and the player can ask for a click instead.
const START_VOLUME = 0.01

const AmbientHost = ({ isIdle }: { isIdle: boolean }) => {
  const dispatch = useAppDispatch()
  const extras = useAppSelector(state => state.player.extras)
  const skip = useAppSelector(state => state.player._ambientSkip)
  // with two players open (a TV and a laptop, say), only the one the server picks plays music,
  // so they don't play different songs at once with the status showing only one of them
  const leader = useAppSelector(state => state.status.ambientLeader)
  const isLeader = !leader || leader === socket.id
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const listRef = useRef<Track[]>([])
  const idxRef = useRef(0)
  const fadeRef = useRef<number | null>(null)
  const wantRef = useRef(false)
  const errorsRef = useRef(0)
  const blockedRef = useRef(false)
  const nowRef = useRef('')
  const expectPauseUntilRef = useRef(0) // our own pauses and song changes aren't the browser blocking us
  const sourceRef = useRef({ source: extras.ambientSource, clean: extras.ambientClean, shuffle: extras.ambientShuffle })
  const volRef = useRef(extras.ambientVolume)
  useEffect(() => {
    volRef.current = extras.ambientVolume
  }, [extras.ambientVolume])

  useEffect(() => saveExtras(extras), [extras])

  const upNext = () => listRef.current.slice(idxRef.current, idxRef.current + 3).map(t => `${t.title} – ${t.artist}`)
  const setNow = (now: string) => {
    nowRef.current = now
    blockedRef.current = false
    dispatch(playerStatus({ ambientNow: now, ambientNext: now ? upNext() : [], ambientBlocked: false }, true))
  }
  // the browser won't play sound until someone clicks the player: say so everywhere instead of
  // showing a song that isn't really playing (the player shows a "click to start" card)
  const setBlocked = (blocked: boolean) => {
    if (blocked === blockedRef.current) return
    blockedRef.current = blocked
    dispatch(playerStatus(blocked
      ? { ambientBlocked: true, ambientNow: '', ambientNext: [] }
      : { ambientBlocked: false }, true))
  }
  const ourPause = () => {
    expectPauseUntilRef.current = Date.now() + 1500
  }

  // timer-based (not requestAnimationFrame): animation frames stop when the player window is
  // covered or minimized, which would leave the music stuck at zero volume
  const fadeTo = (target: number, then?: () => void) => {
    const a = audioRef.current
    if (!a) return
    if (fadeRef.current) clearInterval(fadeRef.current)
    const from = a.volume
    const start = Date.now()
    fadeRef.current = window.setInterval(() => {
      const k = Math.min(1, (Date.now() - start) / FADE_MS)
      a.volume = Math.max(0, Math.min(1, from + (target - from) * k))
      if (k >= 1) {
        if (fadeRef.current) clearInterval(fadeRef.current)
        fadeRef.current = null
        then?.()
      }
    }, 50)
  }

  const loadList = async () => {
    try {
      const { source, clean, shuffle } = sourceRef.current
      const q = new URLSearchParams({ source, clean: clean ? '1' : '', shuffle: shuffle ? '1' : '0' })
      const res = await fetch(`singarr/public/ambient/playlist?${q}`, { credentials: 'same-origin' })
      if (!res.ok) return false
      const list = await res.json() as Track[]
      listRef.current = list
      idxRef.current = 0
      return list.length > 0
    } catch {
      return false
    }
  }

  const playNext = async () => {
    const a = audioRef.current
    if (!a || !wantRef.current) return
    if (idxRef.current >= listRef.current.length && !(await loadList())) {
      // Singarr unreachable (e.g. restarting after an update): keep trying while music is wanted
      setNow('')
      window.setTimeout(playNext, 15000)
      return
    }
    const t = listRef.current[idxRef.current++]
    ourPause()
    a.src = `singarr/public/ambient/${t.id}.mp3`
    a.volume = Math.min(START_VOLUME, volRef.current)
    try {
      await a.play()
      errorsRef.current = 0
      setNow(`${t.title} – ${t.artist}`)
      fadeTo(volRef.current)
    } catch (err) {
      // autoplay blocked: keep this song for the click that unblocks it; a bad file: the 'error' event moves on
      if ((err as Error)?.name === 'NotAllowedError') {
        nowRef.current = `${t.title} – ${t.artist}`
        setBlocked(true)
      }
    }
  }

  // a click or key press on the player after the browser blocked us: carry on with the same song
  const resume = () => {
    const a = audioRef.current
    if (!a || !wantRef.current || !a.paused || !blockedRef.current) return
    if (a.src && !a.ended && !a.error) {
      a.volume = Math.min(START_VOLUME, volRef.current)
      a.play().then(() => {
        setNow(nowRef.current)
        return fadeTo(volRef.current)
      }).catch(() => playNext())
    } else {
      playNext()
    }
  }

  // one audio element for the life of the player
  useEffect(() => {
    const a = new Audio()
    a.preload = 'auto'
    audioRef.current = a
    const onEnded = () => playNext()
    const onError = () => {
      // several failures in a row: the list is stale (e.g. Singarr restarted), so fetch it again
      if (++errorsRef.current >= 3) {
        errorsRef.current = 0
        idxRef.current = listRef.current.length
      }
      setTimeout(playNext, 1500)
    }
    // the browser pausing music we didn't pause (Firefox does this when silent playback gets louder
    // before anyone has clicked the page)
    const onPause = () => {
      if (!wantRef.current || a.ended || Date.now() < expectPauseUntilRef.current) return
      if (navigator.userActivation && navigator.userActivation.hasBeenActive) return
      if (fadeRef.current) clearInterval(fadeRef.current)
      fadeRef.current = null
      setBlocked(true)
    }
    a.addEventListener('ended', onEnded)
    a.addEventListener('error', onError)
    a.addEventListener('pause', onPause)
    window.addEventListener('pointerdown', resume)
    window.addEventListener('keydown', resume)
    return () => {
      ourPause()
      a.pause()
      a.removeEventListener('ended', onEnded)
      a.removeEventListener('error', onError)
      a.removeEventListener('pause', onPause)
      window.removeEventListener('pointerdown', resume)
      window.removeEventListener('keydown', resume)
      audioRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // start/stop with the idle state and the switch
  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    const want = extras.ambientEnabled && isIdle && isLeader
    if (want === wantRef.current) return
    wantRef.current = want
    if (want) {
      if (a.src && a.paused && !a.ended && a.currentTime > 0) {
        a.play().then(() => fadeTo(volRef.current)).catch(() => playNext())
      } else {
        playNext()
      }
    } else {
      setBlocked(false) // nothing to play, so nothing to click for
      fadeTo(0, () => {
        ourPause()
        a.pause()
        // another player has taken over: forget ours quietly rather than blank its status
        if (isLeader) setNow('')
        else dispatch(playerUpdate({ ambientNow: '', ambientNext: [] }))
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extras.ambientEnabled, isIdle, isLeader])

  // volume changes while playing
  useEffect(() => {
    const a = audioRef.current
    if (a && wantRef.current && !a.paused && !fadeRef.current) a.volume = extras.ambientVolume
  }, [extras.ambientVolume])

  // a different playlist (or explicit songs on/off): switch right away
  useEffect(() => {
    const cur = sourceRef.current
    if (cur.source === extras.ambientSource && cur.clean === extras.ambientClean && cur.shuffle === extras.ambientShuffle) return
    sourceRef.current = { source: extras.ambientSource, clean: extras.ambientClean, shuffle: extras.ambientShuffle }
    listRef.current = []
    idxRef.current = 0
    if (wantRef.current) fadeTo(0, () => playNext())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extras.ambientSource, extras.ambientClean, extras.ambientShuffle])

  // "skip this song" from a phone
  useEffect(() => {
    if (skip && wantRef.current) fadeTo(0, () => playNext())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip])

  return null
}

export default AmbientHost
