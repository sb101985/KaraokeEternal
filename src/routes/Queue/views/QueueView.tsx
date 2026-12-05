import React, { useEffect, useRef } from 'react'
import QueueHeader from 'components/QueueHeader/QueueHeader'
import { useAppSelector } from 'store/hooks'
import { ensureState } from 'redux-optimistic-ui'
import { Link } from 'react-router'
import getRoundRobinQueue from '../selectors/getRoundRobinQueue'
import getPendingQueue from '../selectors/getPendingQueue'
import QueueList from '../components/QueueList/QueueList'
import Spinner from 'components/Spinner/Spinner'
import TextOverlay from 'components/TextOverlay/TextOverlay'
import PlayerPreview from 'components/PlayerPreview/PlayerPreview'
import styles from './QueueView.css'

const QUEUE_ITEM_HEIGHT = 92

// Baylor Lab: `docked` renders the queue in the desktop side column
const QueueView = ({ docked = false }: { docked?: boolean }) => {
  const { innerWidth, innerHeight, headerHeight, footerHeight } = useAppSelector(state => state.ui)
  const isInRoom = useAppSelector(state => !!state.user.roomId)
  const isLoading = useAppSelector(state => ensureState(state.queue).isLoading)
  const queue = useAppSelector(getRoundRobinQueue)
  const pending = useAppSelector(getPendingQueue)
  const queueId = useAppSelector(state => state.status.queueId)
  const containerRef = useRef<HTMLDivElement>(null)

  // ensure current song is in view on first mount only
  useEffect(() => {
    if (containerRef.current) {
      const i = queue.result.indexOf(queueId)
      containerRef.current.scrollTop = QUEUE_ITEM_HEIGHT * i
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const list = (
    <div
      className={docked ? `${styles.container} ${styles.docked}` : styles.container}
      ref={containerRef}
      style={docked
        ? undefined
        : {
            paddingTop: headerHeight,
            paddingBottom: footerHeight,
            width: innerWidth,
            height: innerHeight,
          }}
    >
      {!isInRoom && (
        <TextOverlay>
          <h1>Get a Room!</h1>
          <p>
            <Link to='/account'>Sign in to a room</Link>
            {' '}
            to start queueing songs.
          </p>
        </TextOverlay>
      )}

      {/* first, so an empty-queue message can't push the admin menu off screen */}
      {!docked && isInRoom && <QueueHeader className={styles.mobileHeader} />}

      {/* Baylor Lab: live preview of the player screen (admins) */}
      {!docked && isInRoom && <PlayerPreview />}

      {isLoading && <Spinner />}

      {!isLoading && queue.result.length === 0 && pending.length === 0 && (
        <TextOverlay>
          <h1>Queue Empty</h1>
          {docked
            ? <p>Double-click a song (or press Enter) to add it.</p>
            : (
                <p>
                  Tap a song in the
                  {' '}
                  <Link to='/library'>library</Link>
                  {' '}
                  to queue it.
                </p>
              )}
        </TextOverlay>
      )}

      <QueueList />
    </div>
  )

  if (!docked) return list

  // desktop column: the preview stays put above the scrolling queue
  return (
    <div className={styles.dockedWrap}>
      {isInRoom && <PlayerPreview docked />}
      {list}
    </div>
  )
}

export default QueueView
