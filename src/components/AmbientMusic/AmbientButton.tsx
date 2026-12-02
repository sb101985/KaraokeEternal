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
    : on ? (status.ambientNow ? 'Playing' : 'On · waiting') : 'Off'

  return (
    <button
      type='button'
      className={clsx(styles.pill, on && styles.pillOn)}
      onClick={openAmbientMusic}
      title={on && status.ambientNow ? `Background music: ${status.ambientNow}` : 'Background music between singers'}
    >
      <span className={styles.pillIcon}><NavIcon name='library' size={16} /></span>
      <span className={styles.pillText}>
        <strong>Background music</strong>
        <span>
          {on && <i className={styles.dot} />}
          {state}
        </span>
      </span>
    </button>
  )
}

export default AmbientButton
