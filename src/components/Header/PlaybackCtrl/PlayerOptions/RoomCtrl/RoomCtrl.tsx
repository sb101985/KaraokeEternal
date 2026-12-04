// Baylor Lab: the Room tab of the player menu — the room's QR code, who can sign up, and its name and
// password, laid out like the menu's other tabs. These are the same room settings as Account → Rooms.
// QR and guest settings show on the player as they change and save a moment later (like the other
// tabs); name, password and open/closed save with their own button.
import React, { useEffect, useRef, useState } from 'react'
import InputCheckbox from 'components/InputCheckbox/InputCheckbox'
import Slider from 'components/Slider/Slider'
import Button from 'components/Button/Button'
import printQRSign from 'lib/printQRSign'
import roomJoinURL from 'lib/roomJoinURL'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { requestPrefsPush, updateRoom } from 'store/modules/rooms'
import type { IRoomPrefs, Room } from 'shared/types'
import styles from '../MicCtrl/MicCtrl.css'
import roomStyles from './RoomCtrl.css'

const QR_DEFAULTS: IRoomPrefs['qr'] = { isEnabled: false, opacity: 0.625, password: '', size: 0.5 }
const SAVE_DELAY_MS = 600

const RoomCtrl = ({ room }: { room: Room }) => {
  const dispatch = useAppDispatch()
  const roles = useAppSelector(state => state.prefs.roles)
  const [prefs, setPrefs] = useState<IRoomPrefs>(() => room.prefs ?? { qr: QR_DEFAULTS })
  const [prevRoomPrefs, setPrevRoomPrefs] = useState(room.prefs)
  const [name, setName] = useState(room.name)
  const [status, setStatus] = useState(room.status)
  const [password, setPassword] = useState('')
  const [includePassword, setIncludePassword] = useState(!!room.prefs?.qr?.password)
  const [msg, setMsg] = useState('')
  const [waiting, setWaiting] = useState(false) // a change of ours not saved yet
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingRef = useRef<(() => void) | null>(null)

  // the room changed elsewhere (Account → Rooms, another admin): show that, unless a save of ours is waiting
  if (room.prefs !== prevRoomPrefs) {
    setPrevRoomPrefs(room.prefs)
    if (!waiting && room.prefs) setPrefs(room.prefs)
  }

  // a save still waiting when the menu closes goes through
  useEffect(() => () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    pendingRef.current?.()
  }, [])

  const qr = { ...QR_DEFAULTS, ...prefs.qr }

  const changePrefs = (next: IRoomPrefs) => {
    setPrefs(next)
    setWaiting(true)
    dispatch(requestPrefsPush(room.roomId, next)) // the player shows it straight away
    const save = () => {
      pendingRef.current = null
      saveTimerRef.current = null
      setWaiting(false)
      // the saved name and status go along; leaving out the password keeps it as it is
      dispatch(updateRoom({ roomId: room.roomId, data: { name: room.name, status: room.status, prefs: next } }))
    }
    pendingRef.current = save
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(save, SAVE_DELAY_MS)
  }
  const setQr = (update: Partial<IRoomPrefs['qr']>) => changePrefs({ ...prefs, qr: { ...qr, ...update } })

  const roleId = (roleName: string) => roles.result.find(id => roles.entities[id].name === roleName)
  const allowNew = (roleName: string) => !!prefs.roles?.[roleId(roleName) ?? -1]?.allowNew
  const setAllowNew = (roleName: string, allow: boolean) => {
    const id = roleId(roleName)
    if (id === undefined) return
    changePrefs({ ...prefs, roles: { ...prefs.roles, [id]: { ...prefs.roles?.[id], allowNew: allow } } })
  }

  const handleSaveRoom = (e: React.FormEvent) => {
    e.preventDefault()
    const data: Record<string, unknown> = { name, status, prefs }
    if (password) data.password = password
    dispatch(updateRoom({ roomId: room.roomId, data }))
      .unwrap()
      .then(() => {
        setPassword('')
        setMsg('Saved')
        return setTimeout(() => setMsg(''), 3000)
      })
      .catch((err: Error) => setMsg(err?.message || 'Couldn’t save'))
  }

  return (
    <div className={roomStyles.layout}>
      <div>
        <fieldset>
          <legend className={styles.legend}>
            <InputCheckbox
              label='QR code'
              checked={qr.isEnabled}
              onChange={() => setQr({ isEnabled: !qr.isEnabled })}
            />
          </legend>
          <p className={styles.help}>
            Shows a code on the player that guests scan to join the room and request songs.
          </p>

          {qr.isEnabled && (
            <>
              <div className={styles.field}>
                <div className={styles.fieldHead}>
                  <label id='label-room-qr-size'>Size</label>
                  <span className={styles.value}>{`${Math.round(qr.size * 100)}%`}</span>
                </div>
                <Slider
                  min={0}
                  max={1}
                  step={0.05}
                  value={qr.size}
                  onChange={(v: number) => setQr({ size: v })}
                  className={styles.slider}
                  aria-labelledby='label-room-qr-size'
                />
              </div>
              <div className={styles.field}>
                <div className={styles.fieldHead}>
                  <label id='label-room-qr-opacity'>Opacity</label>
                  <span className={styles.value}>{`${Math.round(qr.opacity * 100)}%`}</span>
                </div>
                <Slider
                  min={0.25}
                  max={1}
                  step={0.075}
                  value={qr.opacity}
                  onChange={(v: number) => setQr({ opacity: v })}
                  className={styles.slider}
                  aria-labelledby='label-room-qr-opacity'
                />
              </div>
              <div className={styles.field}>
                <label htmlFor='room-qr-url'>Link</label>
                <input
                  id='room-qr-url'
                  type='text'
                  autoComplete='off'
                  inputMode='url'
                  className={roomStyles.input}
                  value={qr.url ?? ''}
                  onChange={e => setQr({ url: e.target.value || undefined })}
                  placeholder='This site (leave blank)'
                />
              </div>
              {room.hasPassword && (
                <div className={styles.field}>
                  <InputCheckbox
                    label='Include the room password in the code'
                    checked={includePassword}
                    onChange={(e) => {
                      const on = e.currentTarget.checked
                      setIncludePassword(on)
                      if (!on) setQr({ password: '' })
                    }}
                  />
                  {includePassword && (
                    <input
                      type='password'
                      autoComplete='new-password'
                      className={roomStyles.input}
                      value={qr.password ?? ''}
                      onChange={e => setQr({ password: e.target.value })}
                      onFocus={e => e.target.select()}
                      placeholder='Room password'
                    />
                  )}
                </div>
              )}
            </>
          )}

          <div className={roomStyles.buttons}>
            <Button
              variant='default'
              onClick={() => printQRSign({ url: roomJoinURL(room.roomId, qr, true), roomName: room.name })}
            >
              Print a QR code sign
            </Button>
          </div>
        </fieldset>
      </div>

      <div className={roomStyles.column}>
        <fieldset>
          <legend className={styles.legend}>Sign-ups</legend>
          <p className={styles.help}>
            Whether people joining this room can make a new account.
          </p>
          <div className={roomStyles.checks}>
            <InputCheckbox
              label='Allow new guests'
              checked={allowNew('guest')}
              onChange={e => setAllowNew('guest', e.currentTarget.checked)}
            />
            <InputCheckbox
              label='Allow new standard users'
              checked={allowNew('standard')}
              onChange={e => setAllowNew('standard', e.currentTarget.checked)}
            />
          </div>
        </fieldset>

        <form onSubmit={handleSaveRoom}>
          <fieldset>
            <legend className={styles.legend}>Room</legend>
            <div className={roomStyles.grid}>
              <input
                type='text'
                autoComplete='off'
                aria-label='Room name'
                className={roomStyles.input}
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder='Room name'
              />
              <select
                aria-label='Room status'
                className={roomStyles.input}
                value={status}
                onChange={e => setStatus(e.target.value as Room['status'])}
              >
                <option value='open'>Open</option>
                <option value='closed'>Closed</option>
              </select>
              <input
                type='password'
                autoComplete='new-password'
                aria-label='New room password'
                className={roomStyles.wide}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder={room.hasPassword ? 'New password (leave blank to keep it)' : 'Password (optional)'}
              />
            </div>
            <div className={roomStyles.buttons}>
              {msg && <span className={styles.value}>{msg}</span>}
              <Button
                type='submit'
                variant='default'
                disabled={name === room.name && status === room.status && !password}
              >
                Save
              </Button>
            </div>
          </fieldset>
        </form>
      </div>
    </div>
  )
}

export default RoomCtrl
