import React, { useEffect, useCallback, useState } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import Player from '../Player/Player'
import PlayerTextOverlay from '../PlayerTextOverlay/PlayerTextOverlay'
import MicEffectsHost from '../MicEffects/MicEffectsHost'
import AmbientHost from '../Ambient/AmbientHost'
import IntroCard from '../IntroCard/IntroCard'
import UpdateNotice from '../UpdateNotice/UpdateNotice'
import PlayerQR from '../PlayerQR/PlayerQR'
import getRoundRobinQueue from 'routes/Queue/selectors/getRoundRobinQueue'
import { playerClaim, playerLeave, playerError, playerLoadCurrent, playerPlay, playerStatus, playerCmdPause, playerCmdPlay, playerUpdate, type PlayerState } from '../../modules/player'
import getRoomPrefs from '../../selectors/getRoomPrefs'
import useMediaSource from './useMediaSource'
import type { QueueItem } from 'shared/types'
import styles from './PlayerController.css'
import socket from 'lib/socket'

interface PlayerControllerProps {
  width: number
  height: number
}

const PlayerController = (props: PlayerControllerProps) => {
  const queue = useAppSelector(getRoundRobinQueue)
  const player = useAppSelector(state => state.player)
  const playerVisualizer = useAppSelector(state => state.playerVisualizer)
  const prefs = useAppSelector(state => state.prefs)
  const roomPrefs = useAppSelector(getRoomPrefs)
  const queueItem = queue.entities[player.queueId]
  const isIntro = !!queueItem && player._introQueueId === queueItem.queueId && !player.isAtQueueEnd
  const nextQueueItem = queue.entities[queue.result[queue.result.indexOf(player.queueId) + 1]]

  const { mediaSrc, rgTrackGain, rgTrackPeak } = useMediaSource({
    mediaId: queueItem ? queueItem.mediaId : null,
    mediaType: queueItem ? queueItem.mediaType : null,
    rgTrackGain: queueItem ? queueItem.rgTrackGain : null,
    rgTrackPeak: queueItem ? queueItem.rgTrackPeak : null,
    isReplayGainEnabled: prefs.isReplayGainEnabled,
  })

  const dispatch = useAppDispatch()
  const handleStatus = useCallback((status?: Partial<PlayerState>) => dispatch(playerStatus(status)), [dispatch])
  const handleLoad = () => dispatch(playerLoadCurrent())
  const handlePlay = () => dispatch(playerPlay())
  // Baylor Lab: browsers block sound until the window has been clicked once; ask for the click
  // instead of failing the song
  const [needsClick, setNeedsClick] = useState(false)
  const ambientBlocked = player.ambientBlocked
  const handleError = (msg: string) => {
    if (/not allowed by the user agent|NotAllowedError|didn.t interact|user gesture|autoplay/i.test(msg)) {
      dispatch(playerCmdPause())
      setNeedsClick(true)
      handleStatus()
      return
    }
    dispatch(playerError(msg))
    handleStatus()
  }
  const handleUnblock = () => {
    // background music resumes on its own from this click (AmbientHost listens for it)
    if (!needsClick) return
    setNeedsClick(false)
    dispatch(playerCmdPlay())
  }

  const handleReplay = useCallback((queueId: number) => {
    const nextItem = queue.entities[queueId]
    if (!nextItem) return

    const history = JSON.parse(player.historyJSON)

    if (queueId !== player.queueId) {
      // reset history up to and including the replaying queueId
      const idx = history.lastIndexOf(queueId)
      if (idx !== -1) history.splice(idx)
    }

    handleStatus({
      historyJSON: JSON.stringify(history),
      isAtQueueEnd: false,
      isPlaying: true,
      isVideoKeyingEnabled: nextItem.isVideoKeyingEnabled,
      mediaType: nextItem.mediaType,
      position: 0,
      queueId: nextItem.queueId,
      nextUserId: null,
      _isReplayingQueueId: null,
      _introQueueId: null,
    })
  }, [handleStatus, player.historyJSON, player.queueId, queue.entities])

  const handleLoadNext = useCallback(() => {
    const history = JSON.parse(player.historyJSON)

    // add current item to history (once)
    if (queueItem && history.lastIndexOf(queueItem.queueId) === -1) {
      history.push(queueItem.queueId)
    }

    // queue exhausted?
    if (!nextQueueItem) {
      handleStatus({
        historyJSON: JSON.stringify(history),
        isAtQueueEnd: true,
        mediaType: null,
        _isPlayingNext: false,
      })

      return
    }

    // play next
    handleStatus({
      historyJSON: JSON.stringify(history),
      isAtQueueEnd: false,
      isPlaying: true,
      isVideoKeyingEnabled: nextQueueItem.isVideoKeyingEnabled,
      mediaType: nextQueueItem.mediaType,
      position: 0,
      queueId: nextQueueItem.queueId,
      nextUserId: null,
      _isPlayingNext: false,
      // Baylor Lab: hold the song for the singer's intro card
      _introQueueId: player.extras.introEnabled ? nextQueueItem.queueId : null,
    })
  }, [handleStatus, nextQueueItem, player.extras.introEnabled, player.historyJSON, queueItem])

  // "lock in" the next user that isn't the currently up user, if possible
  useEffect(() => {
    if (!player.nextUserId || queueItem?.userId === nextQueueItem?.userId) {
      for (let i = queue.result.indexOf(queueItem?.queueId) + 1; i < queue.result.length; i++) {
        if (queueItem?.userId !== queue.entities[queue.result[i]].userId) {
          handleStatus({ nextUserId: queue.entities[queue.result[i]].userId })
          return
        }
      }
    }
  }, [handleStatus, nextQueueItem, player.nextUserId, queue, queueItem])

  // always emit status when any of these change
  useEffect(() => handleStatus({ isVideoKeyingEnabled: queueItem?.isVideoKeyingEnabled }), [
    handleStatus,
    player.cdgAlpha,
    player.cdgSize,
    player.isPlaying,
    player.mic,
    player.micDevices,
    player.micStatus,
    player.extras,
    player.ambientNow,
    player.ambientNext,
    player.mp4Alpha,
    player.pitch,
    player.volume,
    playerVisualizer,
    queueItem?.isVideoKeyingEnabled,
  ])

  // emit discrete visualizer changes immediately; keyed on primitives so that
  // dragging the sensitivity slider stays throttled
  useEffect(() => {
    dispatch(playerStatus({}, true))
  }, [dispatch, playerVisualizer.presetKey, playerVisualizer.isEnabled])

  // on mount: this screen is the player (Baylor Lab); on unmount: it isn't any more
  useEffect(() => {
    dispatch(playerClaim())
    dispatch(playerStatus({}, true))
    return () => {
      dispatch(playerLeave())
    }
  }, [dispatch])

  // Baylor Lab: after the server restarts (an update), say we're here again on the new connection;
  // otherwise everyone sees "The player isn't open" until something changes on the player
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const onConnect = () => {
      clearTimeout(t)
      t = setTimeout(() => dispatch(playerStatus({}, true)), 500)
    }
    socket.on('connect', onConnect)
    return () => {
      clearTimeout(t)
      socket.off('connect', onConnect)
    }
  }, [dispatch])

  // playing for first time or playing next?
  useEffect(() => {
    if ((player.isPlaying && player.queueId === -1) || player._isPlayingNext) {
      handleLoadNext()
    }
  }, [handleLoadNext, player.isPlaying, player.queueId, player._isPlayingNext])

  // replaying?
  useEffect(() => {
    if (player._isReplayingQueueId !== null) {
      handleReplay(player._isReplayingQueueId)
    }
  }, [handleReplay, player._isReplayingQueueId])

  // queue was exhausted, but is no longer?
  useEffect(() => {
    if (player.isAtQueueEnd && nextQueueItem && player.isPlaying) {
      handleLoadNext()
    }
  }, [handleLoadNext, player.isPlaying, player.isAtQueueEnd, nextQueueItem])

  // retrying after error?
  useEffect(() => {
    if (player.isErrored && player.isPlaying) {
      handleStatus({ isErrored: false })
    }
  }, [handleStatus, player.isErrored, player.isPlaying])

  return (
    <>
      <Player
        cdgAlpha={player.cdgAlpha}
        cdgSize={player.cdgSize}
        isFetching={player._isFetching}
        isPlaying={player.isPlaying && !isIntro}
        isVisible={!!queueItem && !player.isErrored && !player.isAtQueueEnd}
        isReplayGainEnabled={prefs.isReplayGainEnabled}
        isVideoKeyingEnabled={!!queueItem?.isVideoKeyingEnabled}
        isWebGLSupported={player.isWebGLSupported}
        mediaId={queueItem ? queueItem.mediaId : null}
        mediaKey={queueItem ? queueItem.queueId : null}
        mediaReplayKey={player._lastReplayTime}
        mediaSrc={mediaSrc}
        mediaType={queueItem ? queueItem.mediaType : null}
        mp4Alpha={player.mp4Alpha}
        onEnd={handleLoadNext}
        onError={handleError}
        onLoad={handleLoad}
        onPlay={handlePlay}
        onStatus={handleStatus}
        pitch={player.pitch}
        rgTrackGain={rgTrackGain}
        rgTrackPeak={rgTrackPeak}
        visualizer={playerVisualizer}
        volume={player.volume}
        width={props.width}
        height={props.height}
      />
      <PlayerTextOverlay
        queueItem={queueItem as QueueItem}
        nextQueueItem={nextQueueItem as QueueItem}
        isAtQueueEnd={player.isAtQueueEnd}
        isQueueEmpty={!queue.result.length}
        isErrored={player.isErrored}
        isIntro={isIntro}
        width={props.width}
        height={props.height}
      />
      <MicEffectsHost />
      {/* only offered between songs */}
      <UpdateNotice canShow={!queueItem || player.isAtQueueEnd || !player.isPlaying} />
      <AmbientHost
        isIdle={!queueItem || player.isAtQueueEnd || player.isErrored || isIntro || player.queueId === -1}
      />
      {isIntro && (
        <IntroCard
          key={queueItem?.queueId}
          queueItem={queueItem as QueueItem}
          nextQueueItem={nextQueueItem as QueueItem | undefined}
          seconds={player.extras.introSeconds}
          isPlaying={player.isPlaying}
          onDone={() => dispatch(playerUpdate({ _introQueueId: null }))}
        />
      )}
      {(needsClick || ambientBlocked) && (
        <button type='button' className={styles.unblock} onClick={handleUnblock}>
          <span className={styles.unblockCard}>
            <strong>Click to start the sound</strong>
            <span>
              Your browser needs one click in this window before it will play
              {' '}
              {needsClick ? 'songs' : 'the background music'}
              . To skip this next time, allow autoplay (sound) for this site in the browser’s site settings.
            </span>
          </span>
        </button>
      )}
      {roomPrefs?.qr?.isEnabled && (
        <PlayerQR
          height={props.height}
          prefs={roomPrefs.qr}
          queueItem={queueItem}
        />
      )}
    </>
  )
}

export default PlayerController
