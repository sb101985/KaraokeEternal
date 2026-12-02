import React, { useState } from 'react'
import { createAction } from '@reduxjs/toolkit'
import { ensureState } from 'redux-optimistic-ui'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { useLocation } from 'react-router'
import clsx from 'clsx'
import screenfull from 'screenfull'
import { requestOptions, requestPause, requestPlay, requestPlayNext, requestVolume } from 'store/modules/status'
import NavIcon from 'components/NavIcon/NavIcon'
import VolumeSlider from './VolumeSlider/VolumeSlider'
import NoPlayer from './NoPlayer/NoPlayer'
import PlayerOptions from './PlayerOptions/PlayerOptions'
import styles from './PlaybackCtrl.css'
import { MEDIA_PITCH_SET, MEDIA_USER_PITCH_SET } from 'shared/actionTypes'
import { EXTRAS_DEFAULTS, MIC_DEFAULTS, PlaybackOptions } from 'shared/types'

const setMediaPitch = createAction<{ mediaId: number, pitch: number }>(MEDIA_PITCH_SET)
const setUserPitch = createAction<{ mediaId: number, pitch: number | null }>(MEDIA_USER_PITCH_SET)

const handleFullscreen = () => {
  if (screenfull.isEnabled) {
    const el = document.getElementById('player-fs-container')
    screenfull.request(el)
  }
}

// Baylor Lab: the desktop now-playing bar shows the transport and the extras (volume, options) apart
type Part = 'all' | 'transport' | 'extras'

const PlaybackCtrl = ({ variant = 'header', part = 'all' }: { variant?: 'header' | 'bar', part?: Part }) => {
  const [playerOptionsVisible, setPlayerOptionsVisible] = useState(false)
  const location = useLocation()
  const isPlayer = location.pathname.replace(/\/$/, '').endsWith('/player')

  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const isGuest = useAppSelector(state => state.user.isGuest)
  const userId = useAppSelector(state => state.user.userId)
  const isInRoom = useAppSelector(state => state.user.roomId !== null)
  const status = useAppSelector(state => state.status)

  // the media being played, for saving global/user pitches
  const curMedia = useAppSelector((state) => {
    if (state.status.isAtQueueEnd) return null

    const item = ensureState(state.queue).entities[state.status.queueId]
    return item && item.isOptimistic !== true ? item : null
  })

  // a preference is the singer's own, so it's only offered to them
  const canSetUserPitch = !!curMedia && !isGuest && curMedia.userId === userId

  const dispatch = useAppDispatch()
  const handleOptions = (opts: PlaybackOptions) => dispatch(requestOptions(opts))
  const handleSetGlobalPitch = (pitch: number) => dispatch(setMediaPitch({ mediaId: curMedia.mediaId, pitch }))
  const handleSetUserPitch = (pitch: number | null) => dispatch(setUserPitch({ mediaId: curMedia.mediaId, pitch }))
  const handlePause = () => dispatch(requestPause())
  const handlePlay = () => dispatch(requestPlay())
  const handlePlayNext = () => dispatch(requestPlayNext())
  const handleVolume = (val: number) => dispatch(requestVolume(val))

  const togglePlayerOptions = () => {
    setPlayerOptionsVisible(!playerOptionsVisible)
  }

  if (!status.isPlayerPresent) {
    return (isAdmin && isInRoom && screenfull.isEnabled) ? <NoPlayer /> : null
  }

  return (
    <div className={clsx(styles.container, variant === 'bar' && styles.inBar, part !== 'all' && styles[part])}>
      {part !== 'extras' && (
        <>
          <button
            type='button'
            className={clsx(styles.round, styles.primary)}
            onClick={status.isPlaying ? handlePause : handlePlay}
            aria-label={status.isPlaying ? 'Pause' : 'Play'}
            title={status.isPlaying ? 'Pause' : 'Play'}
          >
            <NavIcon name={status.isPlaying ? 'pause' : 'play'} size={18} />
          </button>
          <button type='button' className={styles.round} onClick={handlePlayNext} aria-label='Play next' title='Skip to the next song'>
            <NavIcon name='next' size={16} />
          </button>
        </>
      )}

      {part !== 'transport' && (
        <>
          <VolumeSlider
            volume={status.volume}
            onVolumeChange={handleVolume}
          />

          <div className={styles.end}>
            {isAdmin && (
              <button
                type='button'
                className={clsx(styles.round, status.extras?.ambientEnabled && styles.on)}
                onClick={() => handleOptions({ extras: { ambientEnabled: !status.extras?.ambientEnabled } })}
                aria-pressed={!!status.extras?.ambientEnabled}
                aria-label='Background music'
                title={status.extras?.ambientEnabled
                  ? `Background music is on${status.ambientNow ? ` — ${status.ambientNow}` : ' (plays when nobody’s singing)'}. Click to turn it off.`
                  : 'Background music is off. Click to play popular songs when nobody’s singing.'}
              >
                <NavIcon name='library' size={17} />
              </button>
            )}
            <button
              type='button'
              className={styles.labeled}
              onClick={togglePlayerOptions}
              aria-expanded={playerOptionsVisible}
              title='Player options: intro cards, key, background music, lyrics display, visualizer and mic effects'
              aria-label='Player options'
            >
              <NavIcon name='sliders' size={18} />
              <span>Player options</span>
            </button>
            {isPlayer && screenfull.isEnabled && (
              <button type='button' className={styles.round} onClick={handleFullscreen} aria-label='Enter fullscreen' title='Fullscreen'>
                <NavIcon name='fullscreen' size={18} />
              </button>
            )}
          </div>
        </>
      )}

      {playerOptionsVisible && (
        <PlayerOptions
          cdgAlpha={status.cdgAlpha}
          cdgSize={status.cdgSize}
          globalPitch={curMedia?.pitch ?? 0}
          isPitchSupported={status.isPitchSupported}
          isVideoKeyingEnabled={status.isVideoKeyingEnabled}
          isVisualizerEnabled={status.visualizer.isEnabled}
          isWebGLSupported={status.isWebGLSupported}
          mediaType={status.mediaType}
          mic={status.mic ?? MIC_DEFAULTS}
          extras={status.extras ?? EXTRAS_DEFAULTS}
          ambientNow={status.ambientNow ?? ''}
          micDevices={status.micDevices ?? []}
          micStatus={status.micStatus ?? ''}
          mp4Alpha={status.mp4Alpha}
          onClose={togglePlayerOptions}
          onRequestOptions={handleOptions}
          onSetGlobalPitch={isAdmin && curMedia ? handleSetGlobalPitch : undefined}
          onSetUserPitch={canSetUserPitch ? handleSetUserPitch : undefined}
          pitch={status.pitch}
          sensitivity={status.visualizer.sensitivity}
          userPitch={curMedia?.userPitch ?? null}
          visualizerPresetName={status.visualizer.presetName}
        />
      )}
    </div>
  )
}

export default PlaybackCtrl
