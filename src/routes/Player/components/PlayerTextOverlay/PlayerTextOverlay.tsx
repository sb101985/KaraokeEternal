import React from 'react'
import NavIcon from 'components/NavIcon/NavIcon'
import { useAppDispatch } from 'store/hooks'
import { requestPlay } from 'store/modules/status'
import UpNow from './UpNow/UpNow'
import Logo from 'components/Logo/Logo'
import type { QueueItem } from 'shared/types'
import styles from './PlayerTextOverlay.css'

interface PlayerTextOverlayProps {
  queueItem?: QueueItem
  nextQueueItem?: QueueItem
  isAtQueueEnd: boolean
  isQueueEmpty: boolean
  isErrored: boolean
  isIntro?: boolean
  width: number
  height: number
}

const PlayerTextOverlay = ({
  isQueueEmpty,
  isAtQueueEnd,
  isErrored,
  isIntro = false,
  nextQueueItem,
  queueItem,
  width,
  height,
}: PlayerTextOverlayProps) => {
  const dispatch = useAppDispatch()
  const handlePlay = () => dispatch(requestPlay())

  let Component

  if (isQueueEmpty || (isAtQueueEnd && !nextQueueItem)) {
    // Baylor Lab: idle screen
    Component = (
      <div className={styles.idle}>
        <Logo className={styles.idleLogo} />
        <p className={styles.idleText}>
          The stage is open — grab your phone and queue up a song.
          <span>karaoke.baylorlab.com</span>
        </p>
      </div>
    )
  } else if (!queueItem || (isAtQueueEnd && nextQueueItem)) {
    Component = (
      <>
        <button className={styles.playButton} onClick={handlePlay} aria-label='Start playing'>
          <span className={styles.playCircle}><NavIcon name='play' size={64} /></span>
          <span className={styles.playLabel}>Start the show</span>
        </button>
      </>
    )
  } else if (isErrored) {
    Component = (
      <>
        <div className={styles.errorBox}>
          <strong>This song couldn’t be played</strong>
          <span>See the queue for details — skip to the next song to keep going.</span>
        </div>
      </>
    )
  } else if (!isIntro) {
    Component = <UpNow queueItem={queueItem} />
  }

  return (
    <div style={{ width, height }} className={styles.container}>
      {Component}
    </div>
  )
}

export default PlayerTextOverlay
