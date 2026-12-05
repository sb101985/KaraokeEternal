import { createAction, createReducer } from '@reduxjs/toolkit'
import { ensureState } from 'redux-optimistic-ui'
import { AppThunk } from 'store/store'
import { CANCEL } from 'redux-throttle'
import getWebGLSupport from 'lib/getWebGLSupport'
import { pitchShifterEngine } from 'lib/pitchShifter'
import { EXTRAS_DEFAULTS, MIC_DEFAULTS, MicDevice, MicSettings, PlayerExtras, PITCH_SEMITONES_MAX, PITCH_SEMITONES_MIN } from 'shared/types'
import {
  PLAYER_CMD_NEXT,
  PLAYER_CMD_OPTIONS,
  PLAYER_CMD_PAUSE,
  PLAYER_CMD_PLAY,
  PLAYER_CMD_REPLAY,
  PLAYER_CMD_VOLUME,
  PLAYER_EMIT_LEAVE,
  PLAYER_EMIT_CLAIM,
  PLAYER_EMIT_STATUS,
  PLAYER_ERROR,
  PLAYER_LOAD,
  PLAYER_PLAY,
  PLAYER_UPDATE,
  REDUX_SLICE_INJECT_NOOP,
} from 'shared/actionTypes'

// internal use
export const playerUpdate = createAction<object>(PLAYER_UPDATE)

// triggered by media events
export const playerError = createAction<string>(PLAYER_ERROR)
export const playerLoad = createAction<{ queueId: number, pitch: number }>(PLAYER_LOAD)
export const playerPlay = createAction(PLAYER_PLAY)
export const playerCmdNext = createAction(PLAYER_CMD_NEXT)

// triggered by clients
export const playerCmdPause = createAction(PLAYER_CMD_PAUSE)
export const playerCmdPlay = createAction(PLAYER_CMD_PLAY)
const playerCmdReplay = createAction<{ queueId: number }>(PLAYER_CMD_REPLAY)
const playerCmdVolume = createAction<number>(PLAYER_CMD_VOLUME)
const playerCmdOptions = createAction<{
  cdgAlpha: number
  cdgSize: number
  mp4Alpha: number
  pitch: number
  mic: Partial<MicSettings>
  extras: Partial<PlayerExtras>
  ambientSkip: boolean
}>(PLAYER_CMD_OPTIONS)

// Baylor Lab: mic settings are kept on the player computer, since that's where the mic is
const MIC_KEY = 'bl-mic'
const clamp = (v: unknown, lo: number, hi: number, d: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d

export const sanitizeMic = (m: Partial<MicSettings> = {}, base: MicSettings = MIC_DEFAULTS): MicSettings => ({
  isEnabled: typeof m.isEnabled === 'boolean' ? m.isEnabled : base.isEnabled,
  deviceId: typeof m.deviceId === 'string' ? m.deviceId : base.deviceId,
  volume: clamp(m.volume, 0, 1.5, base.volume),
  reverb: clamp(m.reverb, 0, 1, base.reverb),
  echo: clamp(m.echo, 0, 1, base.echo),
  clarity: clamp(m.clarity, 0, 1, base.clarity),
  isNoiseReduced: typeof m.isNoiseReduced === 'boolean' ? m.isNoiseReduced : base.isNoiseReduced,
})

const loadMic = (): MicSettings => {
  try {
    return sanitizeMic(JSON.parse(localStorage.getItem(MIC_KEY) || '{}'))
  } catch {
    return { ...MIC_DEFAULTS }
  }
}

const EXTRAS_KEY = 'bl-player-extras'

export const sanitizeExtras = (m: Partial<PlayerExtras> = {}, base: PlayerExtras = EXTRAS_DEFAULTS): PlayerExtras => ({
  introEnabled: typeof m.introEnabled === 'boolean' ? m.introEnabled : base.introEnabled,
  introSeconds: Math.round(clamp(m.introSeconds, 3, 30, base.introSeconds)),
  ambientEnabled: typeof m.ambientEnabled === 'boolean' ? m.ambientEnabled : base.ambientEnabled,
  ambientVolume: clamp(m.ambientVolume, 0, 1, base.ambientVolume),
  ambientSource: typeof m.ambientSource === 'string' && m.ambientSource.length < 80 ? m.ambientSource : base.ambientSource,
  ambientClean: typeof m.ambientClean === 'boolean' ? m.ambientClean : base.ambientClean,
  ambientShuffle: typeof m.ambientShuffle === 'boolean' ? m.ambientShuffle : base.ambientShuffle,
})

const loadExtras = (): PlayerExtras => {
  try {
    return sanitizeExtras(JSON.parse(localStorage.getItem(EXTRAS_KEY) || '{}'))
  } catch {
    return { ...EXTRAS_DEFAULTS }
  }
}

export const saveExtras = (extras: PlayerExtras) => {
  try {
    localStorage.setItem(EXTRAS_KEY, JSON.stringify(extras))
  } catch { /* storage unavailable */ }
}

export const saveMic = (mic: MicSettings) => {
  try {
    localStorage.setItem(MIC_KEY, JSON.stringify(mic))
  } catch { /* storage unavailable */ }
}

// ------------------------------------
// Actions for emitting to room
// ------------------------------------
/**
 * isImmediate skips the throttle's wait, which during playback is nearly always
 * running because position updates arrive several times a second. Cancelling the
 * pending emit first is what makes this safe: it can only hold an older snapshot
 * than the one sent now, and a second unthrottled path would let it go out after.
 */
export function playerStatus (status: Partial<PlayerState> = {}, isImmediate = false): AppThunk {
  return (dispatch, getState) => {
    const { player, playerVisualizer } = getState()

    // update "internal" state (player slice); status is partial
    dispatch(playerUpdate(status))

    // emit full updated status (excluding "private" properties)
    const merged = {
      ...player, // previous complete state
      ...status, // current partial state
    }
    const emitStatus = Object.fromEntries(
      Object.entries(merged).filter(([key]) => !key.startsWith('_')),
    )

    // Baylor Lab: tell the room when the singer's intro card is up (the song is held meanwhile),
    // so the queue's player preview can show it too
    emitStatus.isIntro = merged._introQueueId !== null
      && merged._introQueueId === merged.queueId
      && !merged.isAtQueueEnd

    if (isImmediate) dispatch(playerStatusCancel())

    dispatch({
      type: PLAYER_EMIT_STATUS,
      payload: {
        ...emitStatus,
        visualizer: playerVisualizer,
      },
      meta: {
        // redux-throttle keeps the options from the first action of this type,
        // so these can't vary per call
        throttle: {
          wait: 1000,
          leading: true,
        },
      },
    })
  }
}

/**
 * Apply the stored pitch for the item being loaded: the singer's own preference
 * for the media if they've saved one, else the media's default. Derived here
 * rather than passed in so both callers agree, and so neither has to take the
 * queue as a dependency (see useMediaSource).
 */
export function playerLoadCurrent (): AppThunk {
  return (dispatch, getState) => {
    const { player, queue } = getState()
    const queueItem = ensureState(queue).entities[player.queueId]

    dispatch(playerLoad({
      queueId: player.queueId,
      pitch: queueItem && queueItem.isOptimistic !== true
        ? queueItem.userPitch ?? queueItem.pitch ?? 0
        : 0,
    }))
  }
}

// cancel any throttled/queued status emits
export function playerStatusCancel () {
  return {
    type: CANCEL,
    payload: {
      type: PLAYER_EMIT_STATUS,
    },
  }
}

// Baylor Lab: this screen is the player now (any other screen playing in the room stops)
export function playerClaim () {
  return { type: PLAYER_EMIT_CLAIM }
}

export function playerLeave (): AppThunk {
  return (dispatch) => {
    dispatch(playerStatusCancel())
    dispatch({
      type: PLAYER_EMIT_LEAVE,
    })
  }
}

// ------------------------------------
// Reducer
// ------------------------------------
export interface PlayerState {
  cdgAlpha: number
  cdgSize: number
  errorMessage: string
  historyJSON: string
  isAtQueueEnd: boolean
  isErrored: boolean
  isPitchSupported: boolean
  isPlaying: boolean
  isVideoKeyingEnabled: boolean
  isWebGLSupported: boolean
  mediaType: string | null
  mic: MicSettings
  micDevices: MicDevice[]
  micStatus: string
  extras: PlayerExtras
  ambientNow: string
  ambientNext: string[]
  ambientBlocked: boolean // Baylor Lab: the browser won't play background music until the player gets a click
  mp4Alpha: number
  nextUserId: number | null
  pitch: number
  position: number
  queueId: number
  rgTrackGain: number | null
  rgTrackPeak: number | null
  volume: number
  _isFetching: boolean
  _isPlayingNext: boolean
  _isReplayingQueueId: number | null
  _lastReplayTime: number
  _pitchLoadedForQueueId: number | null
  _introQueueId: number | null
  _ambientSkip: number
}

const initialState: PlayerState = {
  cdgAlpha: 0.5,
  cdgSize: 0.65,
  errorMessage: '',
  historyJSON: '[]', // queueIds (JSON string is hack to pass selector equality check on clients)
  isAtQueueEnd: false,
  isErrored: false,
  isPitchSupported: pitchShifterEngine.isSupported(),
  isPlaying: false,
  isVideoKeyingEnabled: false,
  isWebGLSupported: getWebGLSupport(),
  mediaType: null,
  mic: loadMic(),
  micDevices: [],
  micStatus: '',
  extras: loadExtras(),
  ambientNow: '',
  ambientNext: [],
  ambientBlocked: false,
  mp4Alpha: 0.5,
  nextUserId: null,
  pitch: 0,
  position: 0,
  queueId: -1,
  rgTrackGain: null,
  rgTrackPeak: null,
  volume: 1,
  // "private" internal state that shouldn't be emitted
  _isFetching: false,
  _isPlayingNext: false,
  _isReplayingQueueId: null,
  _lastReplayTime: 0,
  _pitchLoadedForQueueId: null,
  _introQueueId: null,
  _ambientSkip: 0,
}

const playerReducer = createReducer(initialState, (builder) => {
  builder
    .addCase(playerCmdNext, (state) => {
      state._isPlayingNext = true
    })
    .addCase(playerCmdOptions, (state, { payload }) => ({
      ...state,
      cdgAlpha: typeof payload.cdgAlpha === 'number' ? payload.cdgAlpha : state.cdgAlpha,
      cdgSize: typeof payload.cdgSize === 'number' ? payload.cdgSize : state.cdgSize,
      mp4Alpha: typeof payload.mp4Alpha === 'number' ? payload.mp4Alpha : state.mp4Alpha,
      mic: payload.mic && typeof payload.mic === 'object' ? sanitizeMic(payload.mic, state.mic) : state.mic,
      extras: payload.extras && typeof payload.extras === 'object' ? sanitizeExtras(payload.extras, state.extras) : state.extras,
      _ambientSkip: payload.ambientSkip ? state._ambientSkip + 1 : state._ambientSkip,
      pitch: typeof payload.pitch === 'number' && Number.isFinite(payload.pitch)
        ? Math.max(PITCH_SEMITONES_MIN, Math.min(PITCH_SEMITONES_MAX, Math.round(payload.pitch)))
        : state.pitch,
    }))
    .addCase(playerCmdPause, (state) => {
      state.isPlaying = false
    })
    .addCase(playerCmdPlay, (state) => {
      state.isPlaying = true
    })
    .addCase(playerCmdReplay, (state, { payload }) => {
      state._isReplayingQueueId = payload.queueId
      state._lastReplayTime = Date.now()
    })
    .addCase(playerCmdVolume, (state, { payload }) => {
      state.volume = payload
    })
    .addCase(playerError, (state, { payload }) => ({
      ...state,
      errorMessage: payload,
      isErrored: true,
      isPlaying: false,
      _isFetching: false,
    }))
    .addCase(playerLoad, (state, { payload }) => ({
      ...state,
      errorMessage: '',
      isErrored: false,
      // a load fires again when mediaSrc resolves, which for media awaiting
      // ReplayGain analysis is up to a minute after the first one. Applying the
      // default only once per queue item means that second load can't discard a
      // pitch set while waiting.
      pitch: payload.queueId === state._pitchLoadedForQueueId
        ? state.pitch
        : (state.isPitchSupported ? payload.pitch : 0),
      _isFetching: true,
      _pitchLoadedForQueueId: payload.queueId,
    }))
    .addCase(playerPlay, (state) => {
      state._isFetching = false
    })
    .addCase(playerUpdate, (state, { payload }) => ({
      ...state,
      ...payload,
    }))
})

export default playerReducer

declare module 'store/reducers' {
  export interface LazyLoadedSlices {
    player: typeof initialState
  }
}

export const sliceInjectNoOp = createAction(REDUX_SLICE_INJECT_NOOP)
