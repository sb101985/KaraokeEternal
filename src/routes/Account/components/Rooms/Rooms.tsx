import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import Panel from 'components/Panel/Panel'
import EditRoom from './EditRoom/EditRoom'
import { closeRoomEditor, fetchRooms, openRoomEditor } from 'store/modules/rooms'
import { filterByRoom } from '../../modules/users'
import styles from './Rooms.css'

const Rooms = () => {
  const [editorRoom, setEditorRoom] = useState(null)

  const { isEditorOpen } = useAppSelector(state => state.rooms)

  const dispatch = useAppDispatch()
  const handleClose = () => dispatch(closeRoomEditor())
  const navigate = useNavigate()
  const handleFilterUsers = (e: React.MouseEvent<HTMLElement>) => {
    dispatch(filterByRoom(parseInt(e.currentTarget.dataset.roomId)))
    navigate('/account?section=users', { replace: true })
  }
  const handleCreate = () => {
    setEditorRoom(null)
    dispatch(openRoomEditor())
  }

  // once per mount
  useEffect(() => {
    dispatch(fetchRooms())
  }, [dispatch])

  // Baylor Lab: pick a room from the list; its settings are right on the page. New rooms at the bottom.
  const allRooms = useAppSelector(state => state.rooms)
  const myRoomId = useAppSelector(state => state.user.roomId)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const ids = allRooms.result
  const currentId = selectedId !== null && ids.includes(selectedId)
    ? selectedId
    : (myRoomId !== null && ids.includes(myRoomId) ? myRoomId : ids[0])
  const current = currentId !== undefined ? allRooms.entities[currentId] : undefined

  return (
    <>
      <Panel title='Rooms' description='Choose a room to see and change its settings.'>
        <div className={styles.picker}>
          <select
            value={currentId ?? ''}
            onChange={(e) => {
              if (e.target.value === 'new') handleCreate() // the select snaps back to the current room
              else setSelectedId(parseInt(e.target.value, 10))
            }}
            aria-label='Room'
          >
            {ids.map((id) => {
              const r = allRooms.entities[id]
              const extra = [r.status === 'open' ? 'open' : 'closed', r.numUsers ? `${r.numUsers} signed in` : ''].filter(Boolean).join(' · ')
              return <option key={id} value={id}>{`${r.name} (${extra})`}</option>
            })}
            {!ids.length && <option value=''>No rooms yet</option>}
            <option disabled>──────────</option>
            <option value='new'>+ Add a new room…</option>
          </select>
          {current && current.numUsers > 0 && (
            <a className={styles.whoLink} data-room-id={current.roomId} onClick={handleFilterUsers}>
              {`Who’s signed in (${current.numUsers})`}
            </a>
          )}
        </div>
      </Panel>

      {current && (
        <div className={styles.roomCard}>
          <EditRoom key={current.roomId} inline room={current} onClose={handleClose} />
        </div>
      )}

      {isEditorOpen && !editorRoom && <EditRoom onClose={handleClose} />}
    </>
  )
}

export default Rooms
