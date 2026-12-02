import React, { useEffect, useState } from 'react'
import screenfull from 'screenfull'
import combinedReducer from 'store/reducers'
import { useAppSelector, useAppDispatch } from 'store/hooks'
import playerReducer, { sliceInjectNoOp } from '../modules/player'
import playerVisualizerReducer from '../modules/playerVisualizer'
import PlayerController from '../components/PlayerController/PlayerController'
import { fetchCurrentRoom } from 'store/modules/rooms'
import socket from 'lib/socket'
import { PLAYER_REPLACED } from 'shared/actionTypes'
import styles from './PlayerView.css'

const PlayerView = () => {
  const { innerWidth, innerHeight, headerHeight, footerHeight } = useAppSelector(state => state.ui)
  const viewportHeight = innerHeight - headerHeight - footerHeight
  const dispatch = useAppDispatch()

  // @todo: find better place for this?
  if (!useAppSelector(state => state.player)) {
    combinedReducer.inject({ reducerPath: 'player', reducer: playerReducer })
    combinedReducer.inject({ reducerPath: 'playerVisualizer', reducer: playerVisualizerReducer })
    dispatch(sliceInjectNoOp()) // update store with new slices
  }

  // once per mount
  useEffect(() => {
    dispatch(fetchCurrentRoom())
  }, [dispatch])

  // Baylor Lab: only one screen plays at a time; another screen opening the player stops this one
  const [replaced, setReplaced] = useState(false)
  useEffect(() => {
    const onAction = (a: { type?: string }) => {
      if (a?.type === PLAYER_REPLACED) setReplaced(true)
    }
    socket.on('action', onAction)
    return () => {
      socket.off('action', onAction)
    }
  }, [])

  // set page title
  useEffect(() => {
    document.title = 'Baylor Lab Karaoke | Player'
  }, [])

  return (
    <div style={{ overflow: 'hidden' }}>
      <div
        id='player-fs-container'
        className={styles.container}
        style={{
          top: screenfull.isFullscreen ? 0 : headerHeight,
          width: innerWidth,
          height: screenfull.isFullscreen ? innerHeight : viewportHeight,
          overflow: 'hidden',
        }}
      >
        {replaced
          ? (
              <div className={styles.replaced}>
                <h2>The player is open on another screen</h2>
                <p>Only one screen plays at a time, so this one has stopped.</p>
                <button type='button' onClick={() => setReplaced(false)}>Play here instead</button>
              </div>
            )
          : (
              <PlayerController
                width={innerWidth}
                height={screenfull.isFullscreen ? innerHeight : viewportHeight}
              />
            )}
      </div>
    </div>
  )
}

export default PlayerView
