// Baylor Lab: admin dialog for choosing who sings a queued song
import React, { useEffect, useMemo, useState } from 'react'
import HttpApi from 'lib/HttpApi'
import Modal from 'components/Modal/Modal'
import Button from 'components/Button/Button'
import { useAppDispatch } from 'store/hooks'
import { setSinger } from '../../modules/queue'
import styles from './SingerModal.css'

const api = new HttpApi('')

interface Props {
  queueId: number
  title: string
  artist: string
  currentName: string
  currentUserId: number
  onClose: () => void
}

interface ApiUser { userId: number, name: string, username: string, rooms?: number[], role?: string }

const SingerModal = ({ queueId, title, artist, currentName, currentUserId, onClose }: Props) => {
  const dispatch = useAppDispatch()
  const [users, setUsers] = useState<ApiUser[]>([])
  const [name, setName] = useState('')

  useEffect(() => {
    api.get('users').then((res: { result: number[], entities: Record<number, ApiUser> }) => {
      setUsers(res.result.map(id => res.entities[id]).filter(u => u.role !== 'guest' || (u.rooms && u.rooms.length)))
      return true
    }).catch(() => setUsers([]))
  }, [])

  // people in a room right now first, then everyone else
  const sorted = useMemo(() => [...users].sort((a, b) =>
    (Number(!!b.rooms?.length) - Number(!!a.rooms?.length)) || a.name.localeCompare(b.name)), [users])

  const pickUser = (u: ApiUser) => {
    dispatch(setSinger({ queueId, userId: u.userId }))
    onClose()
  }

  const submitName = (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    const match = users.find(u => u.name.toLowerCase() === n.toLowerCase())
    dispatch(setSinger(match ? { queueId, userId: match.userId } : { queueId, name: n }))
    onClose()
  }

  return (
    <Modal title='Who’s singing?' onClose={onClose} className={styles.modal}>
      <p className={styles.song}>
        <strong>{title}</strong>
        <span>{artist}</span>
      </p>

      <form onSubmit={submitName} className={styles.form}>
        <input
          type='text'
          autoFocus
          autoComplete='off'
          placeholder='Type a name…'
          value={name}
          onChange={e => setName(e.target.value)}
          list='kk-singers'
        />
        <datalist id='kk-singers'>
          {sorted.map(u => <option key={u.userId} value={u.name} />)}
        </datalist>
        <Button type='submit' variant='primary' disabled={!name.trim()}>Set singer</Button>
      </form>

      {sorted.length > 0 && (
        <>
          <div className={styles.label}>Or pick someone</div>
          <div className={styles.chips}>
            {sorted.map(u => (
              <button
                key={u.userId}
                type='button'
                className={styles.chip}
                data-current={u.userId === currentUserId && u.name === currentName ? '' : undefined}
                data-online={u.rooms?.length ? '' : undefined}
                onClick={() => pickUser(u)}
              >
                {u.name}
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  )
}

export default SingerModal
