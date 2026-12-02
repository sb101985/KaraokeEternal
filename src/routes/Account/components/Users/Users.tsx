import React, { useEffect, useState } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { closeUserEditor, fetchUsers, filterByOnline, filterByRoom, openUserEditor, type UserWithRoomsAndRole } from '../../modules/users'
import { formatDateTime } from 'lib/dateTime'
import Panel from 'components/Panel/Panel'
import EditUser from './EditUser/EditUser'
import getUsers from '../../selectors/getUsers'
import { fetchRooms } from 'store/modules/rooms'
import styles from './Users.css'

const Users = () => {
  const [editorUser, setEditorUser] = useState<UserWithRoomsAndRole | null>(null)

  const curUserId = useAppSelector(state => state.user.userId)
  const { isEditorOpen, filterOnline, filterRoomId } = useAppSelector(state => state.users)
  const rooms = useAppSelector(state => state.rooms)
  const users = useAppSelector(getUsers)

  const dispatch = useAppDispatch()
  const handleClose = () => dispatch(closeUserEditor())
  const handleFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (e.target.value === 'all') dispatch(filterByOnline(false))
    else if (e.target.value === 'online') dispatch(filterByOnline(true))
    else dispatch(filterByRoom(parseInt(e.target.value, 10)))
  }

  const handleOpen = (e: React.MouseEvent<HTMLElement>) => {
    setEditorUser(users.entities[parseInt(e.currentTarget.dataset.userId)])
    dispatch(openUserEditor())
  }

  // once per mount
  useEffect(() => {
    dispatch(fetchUsers())
    dispatch(fetchRooms()) // for the room choices
  }, [dispatch])

  const rows = users.result.map((userId) => {
    const user = users.entities[userId]

    return (
      <tr key={userId}>
        {userId === curUserId && (
          <td translate='no'>
            <strong>{user.username}</strong>
            {' '}
            (
            {user.name}
            )
          </td>
        )}
        {userId !== curUserId && (
          <td>
            <a data-user-id={userId} onClick={handleOpen}>{user.username}</a>
            {' '}
            (
            {user.name}
            )
          </td>
        )}
        <td>{user.role}</td>
        <td>{formatDateTime(new Date(user.dateCreated * 1000))}</td>
      </tr>
    )
  })

  // Baylor Lab: the filter is a labeled dropdown on the card, like Rooms; new users at the bottom
  const userFilter = (
    <select
      className={styles.usersFilter}
      onChange={handleFilterChange}
      value={filterOnline ? 'online' : filterRoomId || 'all'}
      aria-label='Show'
    >
      <option value='all'>Everyone with an account</option>
      <option value='online'>Signed in now (any room)</option>
      {rooms.result.length > 0 && (
        <optgroup label='Signed in to a room'>
          {rooms.result.map(roomId => (
            <option key={roomId} value={roomId}>
              {`${rooms.entities[roomId].name}${rooms.entities[roomId].numUsers ? ` (${rooms.entities[roomId].numUsers})` : ''}`}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )

  return (
    <>
      <Panel title='Users' description='Accounts aren’t tied to a room. Choose who to list; click a name to edit it.'>
        <>
          <div className={styles.picker}>
            {userFilter}
            <span className={styles.count}>{`${users.result.length} ${users.result.length === 1 ? 'person' : 'people'}`}</span>
          </div>

          <table className={styles.table}>
            <thead>
              <tr>
                <th>Username</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows}
            </tbody>
          </table>
        </>
      </Panel>

      <div className={styles.addWrap}>
        <button type='button' className={styles.add} onClick={handleOpen}>
          + Add a new user
        </button>
      </div>

      {isEditorOpen && (
        <EditUser onClose={handleClose} user={editorUser} />
      )}
    </>
  )
}

export default Users
