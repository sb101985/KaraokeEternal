import { createAction, createReducer } from '@reduxjs/toolkit'
import { RootState, AppDispatch, AppThunk } from 'store/store'
import getUpcoming from '../selectors/getUpcoming'
import {
  QUEUE_ADD,
  QUEUE_MOVE,
  QUEUE_PUSH,
  QUEUE_REMOVE,
  QUEUE_SET_SINGER,
  QUEUE_SET_DUET,
  QUEUE_REORDER,
  QUEUE_SET_ORDER,
  LOGOUT,
} from 'shared/actionTypes'
import type { QueueItem, OptimisticQueueItem } from 'shared/types'

// ------------------------------------
// Actions
// ------------------------------------
const logout = createAction(LOGOUT)
export const moveItem = createAction<{ queueId: number, prevQueueId: number }>(QUEUE_MOVE)
export const removeItem = createAction<{ queueId: number | number[] }>(QUEUE_REMOVE)
export const queuePush = createAction<QueueState>(QUEUE_PUSH)
// Baylor Lab: admins choose who sings a queued song
export const reorderQueue = createAction<{ queueIds: number[] }>(QUEUE_REORDER)
export const setQueueOrder = createAction<{ order: 'fair' | 'manual' }>(QUEUE_SET_ORDER)
export const setSinger = createAction<{ queueId: number, userId?: number, name?: string }>(QUEUE_SET_SINGER)

export const setDuet = createAction<{ queueId: number, name: string | null }>(QUEUE_SET_DUET)

export const queueSong = createAction(QUEUE_ADD, (songId: number, singer?: { userId?: number, name?: string } | null, duet?: string | null) => ({
  payload: { songId, ...(singer ? { singer } : {}), ...(duet ? { duet } : {}) },
  meta: { isOptimistic: true },
}))

export const removeUpcomingItems = (userId: number): AppThunk => (dispatch: AppDispatch, getState: () => RootState) => {
  const upcomingQueueIds = getUpcoming(getState(), userId)
  dispatch(removeItem({ queueId: upcomingQueueIds }))
}

// ------------------------------------
// Reducer
// ------------------------------------
export interface QueueState {
  isLoading: boolean
  result: number[] // queueIds
  entities: Record<number, QueueItem | OptimisticQueueItem>
  order?: 'fair' | 'manual' // Baylor Lab
}

const initialState: QueueState = {
  isLoading: true,
  result: [],
  entities: {},
}

const queueReducer = createReducer(initialState, (builder) => {
  builder
    .addCase(queueSong, (state, { payload }) => {
      // optimistic
      const nextQueueId = state.result.length ? (state.result[state.result.length - 1] as number) + 1 : 1

      state.result.push(nextQueueId)
      state.entities[nextQueueId] = {
        ...payload,
        queueId: nextQueueId,
        prevQueueId: nextQueueId - 1 || null,
        isOptimistic: true,
      }
    })
    .addCase(queuePush, (state, { payload }) => ({
      isLoading: false,
      result: payload.result,
      entities: payload.entities,
      order: payload.order ?? 'fair',
    }))
    .addCase(logout, (state) => {
      state.result = []
      state.entities = {}
    })
})

export default queueReducer
