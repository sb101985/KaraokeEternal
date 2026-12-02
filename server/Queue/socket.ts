import Queue from './Queue.js'
import Rooms from '../Rooms/Rooms.js'
import { QUEUE_ADD, QUEUE_MOVE, QUEUE_REMOVE, QUEUE_PUSH, QUEUE_SET_SINGER, QUEUE_SET_DUET, QUEUE_REORDER, QUEUE_SET_ORDER } from '../../shared/actionTypes.js'

// ------------------------------------
// Action Handlers
// ------------------------------------
const ACTION_HANDLERS = {
  [QUEUE_ADD]: async (sock, { payload }, acknowledge) => {
    const { songId } = payload

    try {
      await Rooms.validate(sock.user.roomId, null, { validatePassword: false })
    } catch (err) {
      return acknowledge({
        type: QUEUE_ADD + '_ERROR',
        error: err.message,
      })
    }

    const queueId = Queue.add({
      roomId: sock.user.roomId,
      songId,
      userId: sock.user.userId,
    })

    // Baylor Lab: an admin can queue a song for someone else in one step
    const singer = payload.singer as { userId?: number, name?: string } | undefined
    if (sock.user.isAdmin && singer && (singer.userId || singer.name)) {
      try {
        Queue.setSinger({ queueId, roomId: sock.user.roomId, userId: singer.userId ?? null, name: singer.name ?? null })
      } catch { /* the song is still queued (as the admin) */ }
    }

    // Baylor Lab: anyone can queue a song as a duet
    if (typeof payload.duet === 'string' && payload.duet.trim()) {
      try {
        Queue.setDuet({ queueId, roomId: sock.user.roomId, name: payload.duet })
      } catch { /* queued without the partner */ }
    }

    // success
    acknowledge({ type: QUEUE_ADD + '_SUCCESS' })

    // to all in room
    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', {
      type: QUEUE_PUSH,
      payload: Queue.get(sock.user.roomId),
    })
  },
  [QUEUE_MOVE]: async (sock, { payload }, acknowledge) => {
    const { queueId, prevQueueId } = payload

    try {
      await Rooms.validate(sock.user.roomId, null, { validatePassword: false })
    } catch (err) {
      return acknowledge({
        type: QUEUE_MOVE + '_ERROR',
        error: err.message,
      })
    }

    if (!sock.user.isAdmin && !(Queue.isOwner(sock.user.userId, queueId))) {
      return acknowledge({
        type: QUEUE_MOVE + '_ERROR',
        error: 'Cannot move another user\'s song',
      })
    }

    Queue.move({
      prevQueueId,
      queueId,
      roomId: sock.user.roomId,
    })

    // success
    acknowledge({ type: QUEUE_MOVE + '_SUCCESS' })

    // tell room
    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', {
      type: QUEUE_PUSH,
      payload: Queue.get(sock.user.roomId),
    })
  },
  [QUEUE_REMOVE]: (sock, { payload }, acknowledge) => {
    const { queueId } = payload
    const ids = Array.isArray(queueId) ? queueId : [queueId]

    if (!sock.user.isAdmin && !(Queue.isOwner(sock.user.userId, ids))) {
      return acknowledge({
        type: QUEUE_REMOVE + '_ERROR',
        error: 'Cannot remove another user\'s song',
      })
    }

    for (const id of ids) {
      Queue.remove(id)
    }

    // success
    acknowledge({ type: QUEUE_REMOVE + '_SUCCESS' })

    // tell room
    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', {
      type: QUEUE_PUSH,
      payload: Queue.get(sock.user.roomId),
    })
  },
  // Baylor Lab: admins drag songs into place (the room then plays them as arranged)
  [QUEUE_REORDER]: (sock, { payload }, acknowledge) => {
    if (!sock.user.isAdmin) {
      return acknowledge({ type: QUEUE_REORDER + '_ERROR', error: 'Only admins can rearrange the queue' })
    }
    const ids = Array.isArray(payload?.queueIds) ? payload.queueIds.filter((n: unknown) => Number.isInteger(n)) : []
    try {
      Queue.reorder(sock.user.roomId, ids)
    } catch (err) {
      return acknowledge({ type: QUEUE_REORDER + '_ERROR', error: (err as Error).message })
    }
    acknowledge({ type: QUEUE_REORDER + '_SUCCESS' })
    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', { type: QUEUE_PUSH, payload: Queue.get(sock.user.roomId) })
  },
  // Baylor Lab: fair rotation (round robin) or as arranged
  [QUEUE_SET_ORDER]: (sock, { payload }, acknowledge) => {
    if (!sock.user.isAdmin) {
      return acknowledge({ type: QUEUE_SET_ORDER + '_ERROR', error: 'Only admins can change the queue order' })
    }
    Queue.setOrder(sock.user.roomId, payload?.order === 'manual' ? 'manual' : 'fair')
    acknowledge({ type: QUEUE_SET_ORDER + '_SUCCESS' })
    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', { type: QUEUE_PUSH, payload: Queue.get(sock.user.roomId) })
  },
  // Baylor Lab: admins choose who sings a queued song (an account or a typed name)
  [QUEUE_SET_DUET]: (sock, { payload }, acknowledge) => {
    const queueId = parseInt(payload?.queueId, 10)
    if (!Number.isInteger(queueId)) return acknowledge({ type: QUEUE_SET_DUET + '_ERROR', error: 'Invalid queueId' })
    if (!sock.user.isAdmin && !Queue.isOwner(sock.user.userId, queueId)) {
      return acknowledge({ type: QUEUE_SET_DUET + '_ERROR', error: 'Only the singer or an admin can change the duet' })
    }
    try {
      Queue.setDuet({ queueId, roomId: sock.user.roomId, name: typeof payload.name === 'string' ? payload.name : null })
    } catch (err) {
      return acknowledge({ type: QUEUE_SET_DUET + '_ERROR', error: (err as Error).message })
    }
    acknowledge({ type: QUEUE_SET_DUET + '_SUCCESS' })
    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', { type: QUEUE_PUSH, payload: Queue.get(sock.user.roomId) })
  },
  [QUEUE_SET_SINGER]: (sock, { payload }, acknowledge) => {
    if (!sock.user.isAdmin) {
      return acknowledge({ type: QUEUE_SET_SINGER + '_ERROR', error: 'Only admins can change the singer' })
    }

    const { queueId, userId, name } = payload ?? {}

    try {
      Queue.setSinger({ queueId: parseInt(queueId, 10), roomId: sock.user.roomId, userId: userId ? parseInt(userId, 10) : null, name })
    } catch (err) {
      return acknowledge({ type: QUEUE_SET_SINGER + '_ERROR', error: err.message })
    }

    acknowledge({ type: QUEUE_SET_SINGER + '_SUCCESS' })

    sock.server.to(Rooms.prefix(sock.user.roomId)).emit('action', {
      type: QUEUE_PUSH,
      payload: Queue.get(sock.user.roomId),
    })
  },
}

export default ACTION_HANDLERS
