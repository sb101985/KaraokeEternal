// Baylor Lab: admin dialog for choosing who sings a queued song
import React, { useEffect, useMemo, useState } from 'react'
import HttpApi from 'lib/HttpApi'
import Modal from 'components/Modal/Modal'
import Button from 'components/Button/Button'
import { useAppSelector } from 'store/hooks'
import styles from './SingerModal.css'

const api = new HttpApi('')

export type SingerChoice = { userId: number, name?: undefined } | { userId?: undefined, name: string }

interface Props {
  title: string
  artist: string
  currentName?: string
  currentUserId?: number
  /** the current duet partner, when editing */
  currentDuet?: string | null
  actionLabel?: string
  /** 'partner': only ask for the second singer (someone queueing their own duet) */
  mode?: 'singer' | 'partner'
  startAsDuet?: boolean
  /** duetName is undefined when the duet option isn't offered, null for a solo */
  onPick: (choice: SingerChoice | null, duetName?: string | null) => void
  onClose: () => void
}

interface ApiUser { userId: number, name: string, username: string, rooms?: number[], role?: string }

const SingerModal = ({ title, artist, currentName, currentUserId, currentDuet = null, actionLabel = 'Set singer', mode = 'singer', startAsDuet = false, onPick, onClose }: Props) => {
  const me = useAppSelector(state => state.user)
  const [users, setUsers] = useState<ApiUser[]>([])
  const [name, setName] = useState('')
  // Baylor Lab: duets — pick the first singer, then who sings with them
  const [isDuet, setIsDuet] = useState(mode === 'partner' || startAsDuet || !!currentDuet)
  const [first, setFirst] = useState<{ choice: SingerChoice | null, label: string } | null>(
    mode === 'partner' ? { choice: null, label: currentName ?? me.name ?? 'you' } : null)
  const askingPartner = isDuet && first !== null

  useEffect(() => {
    api.get('users').then((res: { result: number[], entities: Record<number, ApiUser> }) => {
      setUsers(res.result.map(id => res.entities[id]).filter(u => u.role !== 'guest' || (u.rooms && u.rooms.length)))
      return true
    }).catch(() => setUsers([]))
  }, [])

  // people in a room right now first, then everyone else
  const sorted = useMemo(() => [...users].sort((a, b) =>
    (Number(!!b.rooms?.length) - Number(!!a.rooms?.length)) || a.name.localeCompare(b.name)), [users])

  const finish = (choice: SingerChoice | null, label: string) => {
    if (askingPartner) {
      onPick(first.choice, label)
      onClose()
      return
    }
    if (isDuet) {
      setFirst({ choice, label })
      setName('')
      return
    }
    onPick(choice, null)
    onClose()
  }

  const pickUser = (u: ApiUser) => finish({ userId: u.userId }, u.name)

  const submitName = (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    const match = users.find(u => u.name.toLowerCase() === n.toLowerCase())
    finish(match ? { userId: match.userId } : { name: n }, match ? match.name : n)
  }

  const heading = askingPartner
    ? (mode === 'partner' ? 'Who’s singing with you?' : `Who’s singing with ${first.label}?`)
    : 'Who’s singing?'

  return (
    <Modal title={heading} onClose={onClose} className={styles.modal}>
      <p className={styles.song}>
        <strong>{title}</strong>
        <span>{artist}</span>
      </p>

      {mode === 'singer' && !askingPartner && (
        <label className={styles.duetToggle}>
          <input type='checkbox' checked={isDuet} onChange={() => setIsDuet(!isDuet)} />
          Sing it as a duet
          <span>you’ll pick the second singer next</span>
        </label>
      )}

      {askingPartner && mode === 'singer' && (
        <button type='button' className={styles.back} onClick={() => setFirst(null)}>‹ Back</button>
      )}

      {askingPartner && mode === 'partner' && currentDuet && (
        <button
          type='button'
          className={styles.back}
          onClick={() => {
            onPick(null, null)
            onClose()
          }}
        >
          Make it a solo again
        </button>
      )}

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
        <Button type='submit' variant='primary' disabled={!name.trim()}>
          {isDuet && !askingPartner ? 'Next' : actionLabel}
        </Button>
      </form>

      {sorted.length > 0 && (
        <>
          <div className={styles.label}>Or pick someone</div>
          <div className={styles.chips}>
            {currentUserId === undefined && !askingPartner && me.userId !== null && (
              <button type='button' className={styles.chip} data-me='' onClick={() => pickUser({ userId: me.userId as number, name: me.name ?? '', username: '' })}>
                Me (
                {me.name}
                )
              </button>
            )}
            {sorted.filter(u => (u.userId !== me.userId || currentUserId !== undefined || askingPartner)
              && !(askingPartner && first.choice?.userId === u.userId)
              && !(mode === 'partner' && u.userId === (currentUserId ?? me.userId))).map(u => (
              <button
                key={u.userId}
                type='button'
                className={styles.chip}
                data-current={(askingPartner ? u.name === currentDuet : (u.userId === currentUserId && u.name === currentName)) ? '' : undefined}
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
