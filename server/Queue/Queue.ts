import path from 'path'
import { db } from '../lib/Database.js'
import getLogger from '../lib/Log.js'
import sql from 'sqlate'
import { QueueItem } from '../../shared/types.js'

const log = getLogger('Queue')

// Baylor Lab: typed singer names live in their own table (created on demand, outside
// the migration chain) so this fork's database stays usable by upstream builds
let singerTableReady = false
function ensureSingerTable () {
  if (singerTableReady) return
  db.exec(`CREATE TABLE IF NOT EXISTS "queueSingers" (
    "queueId" integer PRIMARY KEY NOT NULL,
    "name" text NOT NULL
  )`)
  db.exec(`CREATE TABLE IF NOT EXISTS "queueDuets" (
    "queueId" integer PRIMARY KEY NOT NULL,
    "name" text NOT NULL
  )`)
  singerTableReady = true
}

// Baylor Lab: per-room queue order — 'fair' (round robin by singer, the default) or 'manual' (as arranged)
let orderTableReady = false
function ensureOrderTable () {
  if (orderTableReady) return
  db.exec(`CREATE TABLE IF NOT EXISTS "queueOrder" (
    "roomId" integer PRIMARY KEY NOT NULL,
    "mode" text NOT NULL
  )`)
  orderTableReady = true
}

export type QueueOrder = 'fair' | 'manual'

interface QueueEntityBuilding {
  queueId: number
  songId: number
  userId: number
  prevQueueId: number | null
  mediaId: number | null
  relPath?: string | null
  pitch: number | null
  userPitch: number | null
  rgTrackGain: number | null
  rgTrackPeak: number | null
  userDisplayName: string
  userDateUpdated: number
  pathId: number | null
  pathData?: string | null
  isPreferred?: number | null
  mediaType?: 'cdg' | 'mp4'
  isVideoKeyingEnabled?: boolean
}

class Queue {
  /**
   * Add a songId to a room's queue
   */
  static add ({ roomId, songId, userId }: { roomId: number, songId: number, userId: number }): number {
    const fields = new Map()
    fields.set('roomId', roomId)
    fields.set('songId', songId)
    fields.set('userId', userId)
    fields.set('prevQueueId', sql`(
      SELECT queueId
      FROM queue
      WHERE roomId = ${roomId} AND queueId NOT IN (
        SELECT prevQueueId
        FROM queue
        WHERE prevQueueId IS NOT NULL AND roomId = ${roomId}
      )
    )`)

    const query = sql`
      INSERT INTO queue ${sql.tuple(Array.from(fields.keys()).map(sql.column))}
      VALUES ${sql.tuple(Array.from(fields.values()))}
    `
    const res = db.run(String(query), query.parameters)

    if (res.changes !== 1) {
      throw new Error('Could not add song to queue')
    }

    return Number(res.lastID) // Baylor Lab: callers may set the singer
  }

  /**
   * Get queued items for a given room
   */
  static getOrder (roomId: number): QueueOrder {
    ensureOrderTable()
    const q = sql`SELECT mode FROM queueOrder WHERE roomId = ${roomId}`
    const row = db.get<{ mode: string }>(String(q), q.parameters)
    return row?.mode === 'manual' ? 'manual' : 'fair'
  }

  static setOrder (roomId: number, mode: QueueOrder): void {
    ensureOrderTable()
    const q = sql`INSERT INTO queueOrder (roomId, mode) VALUES (${roomId}, ${mode})
      ON CONFLICT(roomId) DO UPDATE SET mode = excluded.mode`
    db.run(String(q), q.parameters)
  }

  /**
   * Baylor Lab: put the given (upcoming) items in this order, after everything else, and switch the
   * room to 'manual' order so it's played as arranged
   */
  static reorder (roomId: number, upcoming: number[]): void {
    const rowsQ = sql`SELECT queueId, prevQueueId FROM queue WHERE roomId = ${roomId}`
    const rows = db.all<{ queueId: number, prevQueueId: number | null }>(String(rowsQ), rowsQ.parameters)
    const ids = new Set(rows.map(r => r.queueId))
    if (!upcoming.every(id => ids.has(id))) throw new Error('Queue item not found')

    // current chain
    const next = new Map<number | null, number>()
    rows.forEach(r => next.set(r.prevQueueId, r.queueId))
    const chain: number[] = []
    let cur = next.get(null)
    while (cur !== undefined && chain.length < rows.length) {
      chain.push(cur)
      cur = next.get(cur)
    }
    rows.forEach(r => !chain.includes(r.queueId) && chain.push(r.queueId))

    const moving = new Set(upcoming)
    const order = chain.filter(id => !moving.has(id)).concat(upcoming)

    db.exec('BEGIN IMMEDIATE')
    db.exec('PRAGMA defer_foreign_keys = ON')
    try {
      order.forEach((id, i) => {
        const prev = i === 0 ? null : order[i - 1]
        const q = sql`UPDATE queue SET prevQueueId = ${prev} WHERE queueId = ${id}`
        db.run(String(q), q.parameters)
      })
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    this.setOrder(roomId, 'manual')
  }

  static get (roomId: number): { result: number[], entities: Record<number, QueueItem>, order: QueueOrder } {
    ensureSingerTable()
    const chain: number[] = []
    const orphaned = new Set<number>()
    const entities: Record<number, QueueEntityBuilding> = {}
    const map = new Map()
    const pathData = new Map()
    let curQueueId = null

    // media and paths are LEFT JOINed so that queue items whose media was
    // removed (e.g. mid-scan) still anchor the prevQueueId chain; they're
    // kept out of the payload below
    const query = sql`
      SELECT queueId, songId, queue.userId, prevQueueId,
        media.mediaId, media.relPath, media.pitch, userPitches.pitch AS userPitch,
        media.rgTrackGain, media.rgTrackPeak,
        COALESCE(queueSingers.name, users.name) AS userDisplayName, queueSingers.name AS singerName, queueDuets.name AS duetName,
        users.dateUpdated AS userDateUpdated,
        paths.pathId, paths.data AS pathData,
        -- the only aggregate here, so sqlite's bare column rule makes every
        -- media.* above come from the row it picked: adding a second aggregate
        -- would break that, and a song's media could then disagree. userPitches
        -- is unique per (userId, mediaId), so it adds no rows and its pitch is
        -- the one for the picked media.
        MAX(isPreferred) AS isPreferred
      FROM queue
        INNER JOIN users USING(userId)
        LEFT JOIN queueSingers USING(queueId)
        LEFT JOIN queueDuets USING(queueId)
        LEFT JOIN media USING(songId)
        LEFT JOIN paths USING(pathId)
        LEFT JOIN userPitches ON userPitches.mediaId = media.mediaId AND userPitches.userId = queue.userId
      WHERE roomId = ${roomId}
      GROUP BY queueId
      ORDER BY queueId
    `
    const rows = db.all<{
      queueId: number
      songId: number
      userId: number
      prevQueueId: number
      mediaId: number | null
      relPath: string | null
      pitch: number | null
      userPitch: number | null
      rgTrackGain: number | null
      rgTrackPeak: number | null
      userDisplayName: string
      singerName: string | null
      duetName: string | null
      userDateUpdated: number
      pathId: number | null
      pathData: string | null
      isPreferred: number | null
    }>(String(query), query.parameters)

    for (const row of rows) {
      // every row participates in the chain, orphaned or not
      if (row.prevQueueId === null) {
        // found the first item
        chain.push(row.queueId)
        curQueueId = row.queueId
      } else {
        // map indexed by prevQueueId
        map.set(row.prevQueueId, row.queueId)
      }

      const { relPath, pathId } = row

      if (row.mediaId === null || relPath === null || pathId === null) {
        orphaned.add(row.queueId)
        continue
      }

      if (!pathData.has(pathId)) {
        pathData.set(pathId, row.pathData === null ? null : JSON.parse(row.pathData))
      }

      const pathPrefs = pathData.get(pathId)?.prefs

      entities[row.queueId] = row
      entities[row.queueId].mediaType = this.getType(relPath)
      entities[row.queueId].isVideoKeyingEnabled = !!pathPrefs?.isVideoKeyingEnabled

      // don't send over the wire
      delete entities[row.queueId].relPath
      delete entities[row.queueId].isPreferred
      delete entities[row.queueId].pathData
    }

    while (chain.length < rows.length) {
      // get the item whose prevQueueId references the current one
      const nextQueueId = map.get(curQueueId)

      if (nextQueueId === undefined) {
        log.error('queue chain broken in room %s at queueId %s', roomId, curQueueId)

        // degrade to insertion order for the unreachable remainder
        for (const row of rows) {
          if (!chain.includes(row.queueId)) chain.push(row.queueId)
        }

        break
      }

      chain.push(nextQueueId)
      curQueueId = nextQueueId
    }

    const result = chain.filter(queueId => !orphaned.has(queueId))
    return { result, entities: entities as unknown as Record<number, QueueItem>, order: this.getOrder(roomId) }
  }

  /**
   * Move a queue item
   */
  static move ({ prevQueueId, queueId, roomId }: { prevQueueId: number | null, queueId: number, roomId: number }): void {
    if (queueId === prevQueueId) {
      throw new Error('Invalid prevQueueId')
    }

    if (prevQueueId === -1) prevQueueId = null

    db.exec('BEGIN IMMEDIATE')
    db.exec('PRAGMA defer_foreign_keys = ON')

    try {
      // get the current parent and validate prevQueueId
      const curQuery = sql`
        SELECT q.prevQueueId,
          CASE WHEN ${prevQueueId} IS NULL THEN 1
               WHEN EXISTS (SELECT 1 FROM queue WHERE queueId = ${prevQueueId} AND roomId = ${roomId}) THEN 1
               ELSE 0
          END AS prevValid
        FROM queue q
        WHERE q.queueId = ${queueId} AND q.roomId = ${roomId}
      `
      const curRow = db.get<{ prevQueueId: number | null, prevValid: number }>(String(curQuery), curQuery.parameters)

      if (!curRow) {
        throw new Error(`queueId ${queueId} not found in room ${roomId}`)
      }

      if (!curRow.prevValid) {
        throw new Error(`prevQueueId ${prevQueueId} not found in room ${roomId}`)
      }

      const curParent = curRow.prevQueueId

      // already in correct position?
      if (curParent === prevQueueId) {
        db.exec('COMMIT')
        return
      }

      // perform the move
      const updateQuery = sql`
        UPDATE queue
        SET prevQueueId = CASE
          WHEN prevQueueId = ${queueId} THEN ${curParent}
          WHEN queueId != ${queueId} AND prevQueueId ${prevQueueId === null ? sql`IS NULL` : sql`= ${prevQueueId}`} THEN ${queueId}
          WHEN queueId = ${queueId} THEN ${prevQueueId}
          ELSE prevQueueId
        END
        WHERE roomId = ${roomId} 
          AND (
            prevQueueId = ${queueId} 
            OR (queueId != ${queueId} AND prevQueueId ${prevQueueId === null ? sql`IS NULL` : sql`= ${prevQueueId}`})
            OR queueId = ${queueId}
          )
      `
      db.run(String(updateQuery), updateQuery.parameters)

      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  /**
   * Delete a queue item
   */
  static remove (queueId: number): void {
    db.exec('BEGIN IMMEDIATE')
    db.exec('PRAGMA defer_foreign_keys = ON') // v0.9 betas didn't have prevQueueId DEFERRABLE

    try {
      const deleteQuery = sql`
        DELETE FROM queue
        WHERE queueId = ${queueId}
        RETURNING prevQueueId
      `
      const deletedRow = db.get<{ prevQueueId: number | null }>(String(deleteQuery), deleteQuery.parameters)

      if (deletedRow === undefined) {
        throw new Error(`Could not remove queueId: ${queueId}`)
      }

      ensureSingerTable()
      const delSinger = sql`DELETE FROM queueSingers WHERE queueId = ${queueId}`
      db.run(String(delSinger), delSinger.parameters)
      const delDuet = sql`DELETE FROM queueDuets WHERE queueId = ${queueId}`
      db.run(String(delDuet), delDuet.parameters)

      // close the gap
      const updateQuery = sql`
        UPDATE queue
        SET prevQueueId = ${deletedRow.prevQueueId}
        WHERE prevQueueId = ${queueId}
      `
      db.run(String(updateQuery), updateQuery.parameters)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  /**
   * Check if user owns queue item(s)
   */
  static isOwner (userId: number, queueId: number | number[]): boolean {
    const ids = Array.isArray(queueId) ? queueId : [queueId]
    if (ids.length === 0) return false

    const query = sql`
      SELECT COUNT(*) AS count
      FROM queue
      WHERE userId = ${userId} AND queueId IN ${sql.tuple(ids)}
    `
    const res = db.get<{ count: number }>(String(query), query.parameters)
    return res.count === ids.length
  }

  /**
   * Baylor Lab: set who sings a queued song. A name that matches an account makes that
   * account the singer; any other name is shown as typed.
   */
  static setSinger ({ queueId, roomId, userId, name }: { queueId: number, roomId: number, userId?: number | null, name?: string | null }): void {
    ensureSingerTable()
    const trimmed = (name ?? '').trim().slice(0, 64)

    if (!userId && trimmed) {
      const q = sql`SELECT userId FROM users WHERE name = ${trimmed} COLLATE NOCASE OR username = ${trimmed} COLLATE NOCASE LIMIT 1`
      const match = db.get<{ userId: number }>(String(q), q.parameters)
      if (match) userId = match.userId
    }

    db.exec('BEGIN IMMEDIATE')
    try {
      const exists = sql`SELECT 1 AS ok FROM queue WHERE queueId = ${queueId} AND roomId = ${roomId}`
      if (!db.get(String(exists), exists.parameters)) throw new Error('Queue item not found')

      if (userId) {
        const upd = sql`UPDATE queue SET userId = ${userId} WHERE queueId = ${queueId}`
        db.run(String(upd), upd.parameters)
        const del = sql`DELETE FROM queueSingers WHERE queueId = ${queueId}`
        db.run(String(del), del.parameters)
      } else if (trimmed) {
        const ins = sql`INSERT INTO queueSingers (queueId, name) VALUES (${queueId}, ${trimmed})
          ON CONFLICT(queueId) DO UPDATE SET name = excluded.name`
        db.run(String(ins), ins.parameters)
      } else {
        const del = sql`DELETE FROM queueSingers WHERE queueId = ${queueId}`
        db.run(String(del), del.parameters)
      }
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  /**
   * Baylor Lab: the second singer of a duet (a name as shown); null or empty clears it
   */
  static setDuet ({ queueId, roomId, name }: { queueId: number, roomId: number, name?: string | null }): void {
    ensureSingerTable()
    const trimmed = (name ?? '').trim().slice(0, 64)
    const exists = sql`SELECT 1 AS ok FROM queue WHERE queueId = ${queueId} AND roomId = ${roomId}`
    if (!db.get(String(exists), exists.parameters)) throw new Error('Queue item not found')

    const q = trimmed
      ? sql`INSERT INTO queueDuets (queueId, name) VALUES (${queueId}, ${trimmed})
          ON CONFLICT(queueId) DO UPDATE SET name = excluded.name`
      : sql`DELETE FROM queueDuets WHERE queueId = ${queueId}`
    db.run(String(q), q.parameters)
  }

  /**
   * Get media type from file extension
   */
  static getType (file: string): 'cdg' | 'mp4' {
    return /\.mp4/i.test(path.extname(file)) ? 'mp4' : 'cdg'
  }
}

export default Queue
