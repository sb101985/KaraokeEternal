// Baylor Lab: queue title with counts and a menu of queue controls (clear, remove a singer's songs…)
import React, { useMemo, useState } from 'react'
import clsx from 'clsx'
import { ensureState } from 'redux-optimistic-ui'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { removeItem, setQueueOrder } from 'routes/Queue/modules/queue'
import getPlayerHistory from 'routes/Queue/selectors/getPlayerHistory'
import ContextMenu, { type MenuItem } from 'components/ContextMenu/ContextMenu'
import Modal from 'components/Modal/Modal'
import Button from 'components/Button/Button'
import printQRSign from 'lib/printQRSign'
import { requestOptions } from 'store/modules/status'
import roomJoinURL from 'lib/roomJoinURL'
import styles from './QueueHeader.css'

interface Confirm { title: string, body: string, action: string, ids: number[] }

const QueueHeader = ({ className }: { className?: string }) => {
  const dispatch = useAppDispatch()
  const queue = useAppSelector(state => ensureState(state.queue))
  const history = useAppSelector(getPlayerHistory)
  const status = useAppSelector(state => state.status)
  const songs = useAppSelector(state => state.songs.entities)
  const { isAdmin, userId, roomId } = useAppSelector(state => state.user)
  const room = useAppSelector(state => (roomId !== null ? state.rooms.entities[roomId] : undefined))
  const [menu, setMenu] = useState<{ x: number, y: number } | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)

  const curId = status.isAtQueueEnd ? -1 : status.queueId

  const { upcoming, played, bySinger, minutes } = useMemo(() => {
    const hist = new Set(history)
    const up: number[] = []
    const done: number[] = []
    const singers = new Map<string, { name: string, ids: number[] }>()
    let secs = 0
    queue.result.forEach((id) => {
      const it = queue.entities[id]
      if (!it || it.isOptimistic) return
      if (hist.has(id) && id !== curId) {
        done.push(id)
      } else if (id !== curId) {
        up.push(id)
        secs += songs[it.songId]?.duration ?? 0
        const key = it.singerName ? 'n:' + it.singerName : 'u:' + it.userId
        const s = singers.get(key) ?? { name: it.userDisplayName, ids: [] }
        s.ids.push(id)
        singers.set(key, s)
      }
    })
    return { upcoming: up, played: done, bySinger: [...singers.values()], minutes: Math.round(secs / 60) }
  }, [queue, history, curId, songs])

  const mine = upcoming.filter(id => queue.entities[id]?.userId === userId && !queue.entities[id]?.isOptimistic)
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

  const order = queue.order ?? 'fair'
  const music = !!status.extras?.ambientEnabled
  const items: MenuItem[] = isAdmin
    ? [
        {
          label: (order === 'fair' ? '✓ ' : '\u2003') + 'Fair rotation (take turns by singer)',
          onSelect: () => dispatch(setQueueOrder({ order: 'fair' })),
        },
        {
          label: (order === 'manual' ? '✓ ' : '\u2003') + 'As arranged (drag songs into place)',
          onSelect: () => dispatch(setQueueOrder({ order: 'manual' })),
        },
        { label: '', separator: true },
        {
          label: !status.isPlayerPresent
            ? '\u2003Background music (open the player first)'
            : (music ? '✓ ' : '\u2003') + 'Background music between singers',
          disabled: !status.isPlayerPresent,
          onSelect: () => dispatch(requestOptions({ extras: { ambientEnabled: !music } })),
        },
        {
          label: 'Print the QR code sign…',
          disabled: roomId === null,
          onSelect: () => printQRSign({ url: roomJoinURL(roomId as number, room?.prefs?.qr, true), roomName: room?.name }),
        },
        { label: '', separator: true },
        {
          label: `Clear the queue (${upcoming.length})…`,
          danger: true,
          disabled: !upcoming.length,
          onSelect: () => setConfirm({
            title: 'Clear the queue?',
            body: `This removes ${plural(upcoming.length, 'upcoming song')}. The song that’s playing now keeps going.`,
            action: 'Clear the queue',
            ids: upcoming,
          }),
        },
        {
          label: `Clear played songs (${played.length})…`,
          disabled: !played.length,
          onSelect: () => setConfirm({
            title: 'Clear played songs?',
            body: `This removes ${plural(played.length, 'song')} that already played from the list.`,
            action: 'Clear played songs',
            ids: played,
          }),
        },
        ...(bySinger.length > 1 ? [{ label: '', separator: true }] : []),
        ...(bySinger.length > 1
          ? bySinger.map(s => ({
              label: `Remove ${s.name}’s songs (${s.ids.length})…`,
              onSelect: () => setConfirm({
                title: `Remove ${s.name}’s songs?`,
                body: `This removes ${plural(s.ids.length, 'upcoming song')} by ${s.name}.`,
                action: 'Remove',
                ids: s.ids,
              }),
            }))
          : []),
      ]
    : [{
        label: `Remove my upcoming songs (${mine.length})…`,
        danger: true,
        disabled: !mine.length,
        onSelect: () => setConfirm({
          title: 'Remove your upcoming songs?',
          body: `This takes ${plural(mine.length, 'song')} of yours out of the queue.`,
          action: 'Remove my songs',
          ids: mine,
        }),
      }]

  return (
    <div className={clsx(styles.header, className)}>
      <div className={styles.titles}>
        <span className={styles.title}>Queue</span>
        <span className={styles.sub}>
          {upcoming.length
            ? `${plural(upcoming.length, 'song')} up next${minutes ? ` · about ${minutes} min` : ''}${isAdmin && order === 'manual' ? ' · as arranged' : ''}`
            : 'Nothing up next'}
        </span>
      </div>
      <button
        type='button'
        className={styles.menuBtn}
        aria-label='Queue options'
        title='Queue options'
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setMenu({ x: r.right - 260, y: r.bottom + 6 })
        }}
      >
        <svg viewBox='0 0 24 24' width='18' height='18' aria-hidden='true'>
          <circle cx='5' cy='12' r='1.8' fill='currentColor' />
          <circle cx='12' cy='12' r='1.8' fill='currentColor' />
          <circle cx='19' cy='12' r='1.8' fill='currentColor' />
        </svg>
      </button>

      {menu && <ContextMenu x={menu.x} y={menu.y} title='Queue' items={items} onClose={() => setMenu(null)} />}

      {confirm && (
        <Modal
          title={confirm.title}
          onClose={() => setConfirm(null)}
          className={styles.confirm}
          buttons={(
            <div className={styles.confirmBtns}>
              <Button variant='default' onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                variant='danger'
                onClick={() => {
                  dispatch(removeItem({ queueId: confirm.ids }))
                  setConfirm(null)
                }}
              >
                {confirm.action}
              </Button>
            </div>
          )}
        >
          <p className={styles.confirmBody}>{confirm.body}</p>
        </Modal>
      )}
    </div>
  )
}

export default QueueHeader
