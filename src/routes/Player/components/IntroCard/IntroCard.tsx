// Baylor Lab: full-screen "Up next" card before each song, so the singer can get to the mic
import React, { useEffect, useRef, useState } from 'react'
import UserImage from 'components/UserImage/UserImage'
import { useAppSelector } from 'store/hooks'
import { singersLabel } from 'lib/singersLabel'
import type { QueueItem } from 'shared/types'
import styles from './IntroCard.css'

interface IntroCardProps {
  queueItem: QueueItem
  nextQueueItem?: QueueItem
  seconds: number
  isPlaying: boolean
  onDone: () => void
}

const IntroCard = ({ queueItem, nextQueueItem, seconds, isPlaying, onDone }: IntroCardProps) => {
  const song = useAppSelector(state => state.songs.entities[queueItem.songId])
  const artist = useAppSelector(state => (song ? state.artists.entities[song.artistId]?.name : ''))
  const [left, setLeft] = useState(seconds)
  const doneRef = useRef(onDone)
  useEffect(() => {
    doneRef.current = onDone
  }, [onDone])

  useEffect(() => {
    if (!isPlaying) return
    if (left <= 0) {
      doneRef.current()
      return
    }
    const t = setTimeout(() => setLeft(l => l - 1), 1000)
    return () => clearTimeout(t)
  }, [isPlaying, left])

  const pct = Math.max(0, Math.min(1, left / seconds))
  const then = nextQueueItem && singersLabel(nextQueueItem) !== singersLabel(queueItem) ? singersLabel(nextQueueItem) : ''

  return (
    <button type='button' className={styles.card} onClick={() => doneRef.current()} aria-label='Start the song now'>
      <span className={styles.label}>Up next</span>
      <span className={styles.avatars}>
        <UserImage
          userId={queueItem.userId}
          dateUpdated={queueItem.userDateUpdated}
          name={queueItem.userDisplayName}
          className={styles.avatar}
        />
        {queueItem.duetName && (
          <span className={styles.avatarText}>{queueItem.duetName.slice(0, 2).toUpperCase()}</span>
        )}
      </span>
      <span className={styles.singer}>{singersLabel(queueItem)}</span>
      <span className={styles.song}>
        {song?.title}
        <span>{artist}</span>
      </span>

      <span className={styles.countdown} style={{ '--pct': pct } as React.CSSProperties}>
        <svg viewBox='0 0 100 100' aria-hidden>
          <defs>
            <linearGradient id='introGrad' x1='0' y1='0' x2='1' y2='1'>
              <stop offset='0' stopColor='#4fd4ff' />
              <stop offset='1' stopColor='#b36bff' />
            </linearGradient>
          </defs>
          <circle cx='50' cy='50' r='44' className={styles.track} />
          <circle cx='50' cy='50' r='44' className={styles.ring} />
        </svg>
        <b>{isPlaying ? Math.max(0, left) : '❚❚'}</b>
      </span>

      <span className={styles.hint}>
        {isPlaying ? 'Grab the mic! Click anywhere to start now.' : 'Paused'}
        {then && (
          <em>
            Then:
            {' '}
            {then}
          </em>
        )}
      </span>
    </button>
  )
}

export default IntroCard
