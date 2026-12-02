import { Action, Middleware, UnknownAction } from '@reduxjs/toolkit'
import { BEGIN, COMMIT, REVERT } from 'redux-optimistic-ui'
import { Socket } from 'socket.io-client'
import { OptimisticAction } from './store'
import { LIBRARY_PUSH } from 'shared/actionTypes'
import { isPackedLibrary, unpackLibrary } from 'shared/libraryWire'
import { saveLibrary } from 'lib/libraryCache'

// optimistic actions need a transaction id to match BEGIN to COMMIT/REVERT
let transactionID = 0

export default function createSocketMiddleware (socket: Socket, prefix: string): Middleware {
  return (store) => {
    // attach handler for incoming actions (from server)
    socket.on('action', (action) => {
      // Baylor Lab: the library arrives as rows; keep a copy on the device and expand it
      if (action?.type === LIBRARY_PUSH && isPackedLibrary(action.payload)) {
        void saveLibrary(action.payload)
        store.dispatch({ type: LIBRARY_PUSH, payload: unpackLibrary(action.payload) })
        return
      }
      store.dispatch(action)
    })

    return next => (action: Action | OptimisticAction) => {
      // dispatch normally if it's not a socket.io request
      if (!action.type || !action.type.startsWith(prefix)) {
        return next(action)
      }

      const hasMeta = 'meta' in action
      const isOptimistic = hasMeta && (action.meta?.isOptimistic ?? false)

      socket.emit('action', action, (cbAction: UnknownAction) => {
        // make sure callback response is an action
        if (typeof cbAction !== 'object' || typeof cbAction.type !== 'string') {
          return
        }

        if (isOptimistic) {
          cbAction.meta = {
            ...('meta' in cbAction && typeof cbAction.meta === 'object' ? cbAction.meta : {}),
            optimistic: cbAction.error ? { type: REVERT, id: transactionID } : { type: COMMIT, id: transactionID },
          }
        }

        next(cbAction)
      })

      if (!isOptimistic) {
        return next(action)
      }

      // dispatch optimistically?
      transactionID++

      // don't mutate action because we don't need to
      // emit this meta info to the server
      next({
        ...action,
        meta: {
          ...action.meta,
          optimistic: { type: BEGIN, id: transactionID },
        },
      })
    }
  }
}
