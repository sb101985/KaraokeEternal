import React, { useEffect, useRef, useState } from 'react'
import { useAppDispatch } from 'store/hooks'
import { createRoom, removeRoom, updateRoom, requestPrefsPush } from 'store/modules/rooms'
import { getFormData } from 'lib/util'
import Button from 'components/Button/Button'
import Modal from 'components/Modal/Modal'
import Panel from 'components/Panel/Panel'
import UserPrefs from './UserPrefs/UserPrefs'
import QRPrefs from './QRPrefs/QRPrefs'
import type { Room, IRoomPrefs } from 'shared/types'
import styles from './EditRoom.css'

interface EditRoomProps {
  room?: Room
  onClose: () => void
  inline?: boolean // Baylor Lab: a card on the Rooms page instead of a dialog
  embedded?: boolean // Baylor Lab: the Room tab of the player menu (settings save as they change; no Remove)
}

const EditRoom = ({ onClose, room, inline = false, embedded = false }: EditRoomProps) => {
  const formRef = useRef(null)
  const [roomPassword, setRoomPassword] = useState(room && room.hasPassword ? '*'.repeat(32) : '')
  const [prefs, setPrefs] = useState<IRoomPrefs>(room?.prefs || {} as IRoomPrefs)
  const [prevRoom, setPrevRoom] = useState(room)
  const [passwordDirty, setPasswordDirty] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingSaveRef = useRef<(() => void) | null>(null)
  const dispatch = useAppDispatch()

  // a pending auto-save still goes through if the menu closes first
  useEffect(() => () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
      pendingSaveRef.current?.()
    }
  }, [])

  if (room !== prevRoom) {
    setPrevRoom(room)
    if (room?.prefs) setPrefs(room.prefs)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    const data = getFormData(new FormData(formRef.current)) as Record<string, string | IRoomPrefs>
    data.prefs = prefs

    if (room) {
      if (!passwordDirty) delete data.password
      const saving = dispatch(updateRoom({ roomId: room.roomId, data }))
      if (embedded) {
        saving.unwrap()
          .then(() => {
            setPasswordDirty(false)
            setSavedMsg('Saved')
            return setTimeout(() => setSavedMsg(''), 3000)
          })
          .catch((err: Error) => setSavedMsg(err?.message || 'Couldn’t save'))
      }
    } else {
      if (!data.password) delete data.password
      dispatch(createRoom(data))
    }
  }

  const handleRemoveClick = () => {
    if (room && confirm(`Remove room "${room.name}" and its queue?`)) {
      dispatch(removeRoom(room.roomId))
    }
  }

  const handlePrefsChange = (newPrefs: IRoomPrefs) => {
    setPrefs(newPrefs)

    if (room) {
      dispatch(requestPrefsPush(room.roomId, newPrefs))

      // in the player menu, QR and guest settings save as they change (like the other tabs);
      // the room's saved name and status go with them, and leaving out the password keeps it
      if (embedded) {
        const save = () => {
          pendingSaveRef.current = null
          dispatch(updateRoom({ roomId: room.roomId, data: { name: room.name, status: room.status, prefs: newPrefs } }))
        }
        pendingSaveRef.current = save
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
        saveTimerRef.current = setTimeout(() => {
          saveTimerRef.current = null
          save()
        }, 600)
      }
    }
  }

  const handleClose = () => {
    // emit initial prefs
    if (room) {
      dispatch(requestPrefsPush(room.roomId, room.prefs))
    }
    onClose()
  }

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPasswordDirty(true)
    setRoomPassword(e.target.value)
  }

  const form = (
    <form onSubmit={handleSubmit} ref={formRef}>
      <div className={styles.fieldContainer}>
        <input
          type='text'
          autoComplete='off'
          defaultValue={room ? room.name : ''}
          name='name'
          placeholder='Room name'
          // https://github.com/facebook/react/issues/23301
          ref={r => typeof room === 'undefined' ? r?.setAttribute('autofocus', 'true') : undefined}
        />

        <input
          type='password'
          autoComplete='new-password'
          value={roomPassword}
          name='password'
          onChange={handlePasswordChange}
          onFocus={e => e.target.select()}
          placeholder='Room password (optional)'
        />

        <select
          name='status'
          defaultValue={room?.status ?? 'open'}
        >
          <option value='open'>Open</option>
          <option value='closed'>Closed</option>
        </select>
      </div>

      <div className={styles.prefsContainer}>
        <UserPrefs prefs={prefs} onChange={handlePrefsChange} initialExpanded={inline} />
        <QRPrefs initialExpanded={inline || embedded} prefs={prefs} onChange={handlePrefsChange} roomPassword={roomPassword} roomPasswordDirty={passwordDirty} roomId={room?.roomId} roomName={room?.name} />
      </div>

      <div className={styles.btnContainer}>
        {embedded && savedMsg && <span className={styles.savedMsg}>{savedMsg}</span>}
        <Button type='submit' variant='primary'>
          {room ? (embedded ? 'Save name & password' : inline ? 'Save changes' : 'Update Room') : 'Create Room'}
        </Button>
        {room && !embedded && (
          <Button onClick={handleRemoveClick} variant='danger'>
            Remove Room
          </Button>
        )}
        {!inline && !embedded && (
          <Button onClick={handleClose} variant='default'>
            Cancel
          </Button>
        )}
      </div>
    </form>
  )

  if (embedded && room) {
    return <div className={styles.embedded}>{form}</div>
  }

  if (inline && room) {
    return (
      <Panel
        title={room.name}
        description={`${room.status === 'open' ? 'Open' : 'Closed'}${room.numUsers ? ` · ${room.numUsers} signed in` : ''}`}
        contentClassName={styles.inline}
      >
        {form}
      </Panel>
    )
  }

  return (
    <Modal
      className={styles.modal}
      onClose={handleClose}
      title={room ? 'Edit Room' : 'Create Room'}
    >
      {form}
    </Modal>
  )
}

export default EditRoom
