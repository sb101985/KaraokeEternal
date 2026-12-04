// Baylor Lab: background-music button for the bottom bar — shows whether it's on and opens the panel
import React from 'react'
import clsx from 'clsx'
import NavIcon from 'components/NavIcon/NavIcon'
import { useAppSelector } from 'store/hooks'
import { openAmbientMusic } from './openAmbientMusic'
import styles from './AmbientMusic.css'

const AmbientButton = () => {
  const status = useAppSelector(state => state.status)
  const on = status.isPlayerPresent && !!status.extras?.ambientEnabled
  const state = !status.isPlayerPresent
    ? 'Player closed'
    : on ? (status.ambientBlocked ? 'Needs a click on the player screen' : status.ambientNow ? 'Playing' : 'On · waiting') : 'Off'

  return (
    <button
      type='button'
      className={clsx(styles.iconBtn, on && styles.iconOn)}
      onClick={openAmbientMusic}
      aria-label={`Background music: ${state}`}
      title={on && status.ambientNow ? `Background music: ${status.ambientNow}` : `Background music (${state.toLowerCase()})`}
    >
      <NavIcon name='library' size={18} />
      {on && <i className={styles.iconDot} />}
    </button>
  )
}

export default AmbientButton
