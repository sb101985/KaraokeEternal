import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import Panel from 'components/Panel/Panel'
import Button from 'components/Button/Button'
import EditRoom from './EditRoom/EditRoom'
import { closeRoomEditor, fetchRooms, filterByStatus, openRoomEditor } from 'store/modules/rooms'
import { filterByRoom } from '../../modules/users'
import getRoomList from '../../selectors/getRoomList'
import styles from './Rooms.css'

const Rooms = () => {
  const [editorRoom, setEditorRoom] = useState(null)

  const { isEditorOpen, filterStatus } = useAppSelector(state => state.rooms)
  const rooms = useAppSelector(getRoomList)

  const dispatch = useAppDispatch()
  const handleClose = () => dispatch(closeRoomEditor())
  const handleFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (e.currentTarget.value === 'all') dispatch(filterByStatus(false))
    else dispatch(filterByStatus(e.currentTarget.value))
  }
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

  const roomsFilter = (
    <select className={styles.roomsFilter} onChange={handleFilterChange} value={filterStatus === false ? 'all' : filterStatus as string}>
      <option key='all' value='all'>All</option>
      <option key='open' value='open'>Open</option>
      <option key='closed' value='closed'>Closed</option>
    </select>
  )

  // Baylor Lab: every room's settings right on the page (no click-through)
  return (
    <>
      <Panel
        title='Rooms'
        description='Each room’s settings are below. Changes to sign-up and QR code options show on the player right away; Save changes keeps them.'
        titleComponent={roomsFilter}
      >
        <div className={styles.summary}>
          <span>
            {rooms.result.length}
            {rooms.result.length === 1 ? ' room' : ' rooms'}
          </span>
          <Button onClick={handleCreate} variant='primary'>
            Create Room
          </Button>
        </div>
      </Panel>

      {rooms.result.map(roomId => (
        <div key={roomId} className={styles.roomCard}>
          <EditRoom inline room={rooms.entities[roomId]} onClose={handleClose} />
          {rooms.entities[roomId].numUsers > 0 && (
            <a className={styles.whoLink} data-room-id={roomId} onClick={handleFilterUsers}>
              {`Show the ${rooms.entities[roomId].numUsers} people signed in`}
            </a>
          )}
        </div>
      ))}

      {isEditorOpen && !editorRoom && <EditRoom onClose={handleClose} />}
    </>
  )
}

export default Rooms
