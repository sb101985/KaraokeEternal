import React, { useEffect, useRef, useState } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { fetchCurrentRoom } from 'store/modules/rooms'
import EditRoom from 'routes/Account/components/Rooms/EditRoom/EditRoom'
import clsx from 'clsx'
import Modal, { ModalProps } from 'components/Modal/Modal'
import Button from 'components/Button/Button'
import Icon from 'components/Icon/Icon'
import DisplayCtrl from './DisplayCtrl/DisplayCtrl'
import AudioCtrl from './AudioCtrl/AudioCtrl'
import MicCtrl from './MicCtrl/MicCtrl'
import ExtrasCtrl from './ExtrasCtrl/ExtrasCtrl'
import styles from './PlayerOptions.css'
import { MediaType, MicDevice, MicSettings, PlaybackOptions, PlayerExtras } from 'shared/types'

const TABS = [
  { id: 'display', label: 'Display', icon: 'TV' },
  { id: 'audio', label: 'Audio', icon: 'MUSIC_NOTE' },
  { id: 'mic', label: 'Mic', icon: 'MIC' },
  // Baylor Lab: the room's settings (QR code, guests, name, password), for admins
  { id: 'room', label: 'Room', icon: 'QR_CODE' },
] as const

type TabId = typeof TABS[number]['id']

let lastActiveTab: TabId = 'display'

interface PlayerOptionsProps {
  cdgAlpha: number
  cdgSize: number
  globalPitch: number
  isPitchSupported: boolean
  isVideoKeyingEnabled: boolean
  isVisualizerEnabled: boolean
  isWebGLSupported: boolean
  mediaType?: MediaType
  mic: MicSettings
  extras: PlayerExtras
  ambientNow: string
  micDevices: MicDevice[]
  micStatus: string
  mp4Alpha: number
  pitch: number
  sensitivity: number
  userPitch: number | null
  visualizerPresetName: string
  // actions
  onRequestOptions(opts: PlaybackOptions): void
  onSetGlobalPitch?(pitch: number): void
  onSetUserPitch?(pitch: number | null): void
  onClose: ModalProps['onClose']
}

const PlayerOptions = ({
  cdgAlpha,
  cdgSize,
  globalPitch,
  isPitchSupported,
  isVideoKeyingEnabled,
  isVisualizerEnabled,
  isWebGLSupported,
  mediaType,
  mic,
  extras,
  ambientNow,
  micDevices,
  micStatus,
  mp4Alpha,
  pitch,
  sensitivity,
  userPitch,
  visualizerPresetName,
  onRequestOptions,
  onSetGlobalPitch,
  onSetUserPitch,
  onClose,
}: PlayerOptionsProps) => {
  const dispatch = useAppDispatch()
  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const roomId = useAppSelector(state => state.user.roomId)
  const room = useAppSelector(state => (typeof roomId === 'number' ? state.rooms.entities[roomId] : undefined))
  const tabs = TABS.filter(t => t.id !== 'room' || (isAdmin && room))

  // the room list is only loaded on the player and Account pages
  useEffect(() => {
    if (isAdmin && typeof roomId === 'number' && !room) dispatch(fetchCurrentRoom())
  }, [dispatch, isAdmin, roomId, room])

  const [chosenTab, setChosenTab] = useState<TabId>(lastActiveTab)
  const activeTab: TabId = tabs.some(t => t.id === chosenTab) ? chosenTab : 'display'
  const [animatingTab, setAnimatingTab] = useState<TabId | null>(null)
  const tabsRef = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({})

  useEffect(() => {
    lastActiveTab = activeTab
  }, [activeTab])

  const selectTab = (id: TabId) => {
    if (id !== activeTab) setAnimatingTab(id)
    setChosenTab(id)
  }

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return

    const curIdx = tabs.findIndex(tab => tab.id === activeTab)
    const delta = e.key === 'ArrowRight' ? 1 : -1
    const nextTab = tabs[(curIdx + delta + tabs.length) % tabs.length].id

    selectTab(nextTab)
    tabsRef.current[nextTab]?.focus()
  }

  return (
    <Modal
      aria-label='Player Options'
      className={styles.modal}
      headingClassName={styles.tabRow}
      onClose={onClose}
      headingComponent={(
        <div className={styles.tabs} role='tablist' aria-label='Options'>
          {tabs.map(({ id, label, icon }) => (
            <button
              key={id}
              ref={(el) => { tabsRef.current[id] = el }}
              className={clsx(styles.tab, animatingTab === id && styles.tabAnimate)}
              type='button'
              role='tab'
              id={`tab-${id}`}
              aria-label={label}
              aria-selected={activeTab === id}
              aria-controls={`tabpanel-${id}`}
              onClick={() => selectTab(id)}
              onKeyDown={handleTabKeyDown}
              onAnimationEnd={() => setAnimatingTab(null)}
            >
              <Icon icon={icon} />
            </button>
          ))}
        </div>
      )}
      buttons={<Button variant='primary' onClick={onClose}>Done</Button>}
    >
      <div className={styles.panels}>
        <div
          className={clsx(styles.panel, activeTab !== 'display' && styles.panelHidden)}
          role='tabpanel'
          id='tabpanel-display'
          aria-labelledby='tab-display'
        >
          <ExtrasCtrl part='intro' extras={extras} ambientNow={ambientNow} onRequestOptions={onRequestOptions} />
          <DisplayCtrl
            cdgAlpha={cdgAlpha}
            cdgSize={cdgSize}
            isVideoKeyingEnabled={isVideoKeyingEnabled}
            isVisualizerEnabled={isVisualizerEnabled}
            isWebGLSupported={isWebGLSupported}
            mediaType={mediaType}
            mp4Alpha={mp4Alpha}
            onRequestOptions={onRequestOptions}
            sensitivity={sensitivity}
            visualizerPresetName={visualizerPresetName}
          />
        </div>

        <div
          className={clsx(styles.panel, activeTab !== 'audio' && styles.panelHidden)}
          role='tabpanel'
          id='tabpanel-audio'
          aria-labelledby='tab-audio'
        >
          <AudioCtrl
            globalPitch={globalPitch}
            isPitchSupported={isPitchSupported}
            mediaType={mediaType}
            pitch={pitch}
            userPitch={userPitch}
            onRequestOptions={onRequestOptions}
            onSetGlobalPitch={onSetGlobalPitch}
            onSetUserPitch={onSetUserPitch}
          />
          <ExtrasCtrl part='ambient' extras={extras} ambientNow={ambientNow} onRequestOptions={onRequestOptions} />
        </div>

        <div
          className={clsx(styles.panel, activeTab !== 'mic' && styles.panelHidden)}
          role='tabpanel'
          id='tabpanel-mic'
          aria-labelledby='tab-mic'
        >
          <MicCtrl
            mic={mic}
            micDevices={micDevices}
            micStatus={micStatus}
            onRequestOptions={onRequestOptions}
          />
        </div>

        {isAdmin && room && (
          <div
            className={clsx(styles.panel, activeTab !== 'room' && styles.panelHidden)}
            role='tabpanel'
            id='tabpanel-room'
            aria-labelledby='tab-room'
          >
            <EditRoom key={room.roomId} embedded room={room} onClose={() => {}} />
          </div>
        )}
      </div>
    </Modal>
  )
}

export default PlayerOptions
