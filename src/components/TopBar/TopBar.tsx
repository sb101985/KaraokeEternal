// Baylor Lab: desktop menu bar (replaces the bottom tab bar on wide screens)
import React from 'react'
import clsx from 'clsx'
import { NavLink } from 'react-router'
import { useAppSelector } from 'store/hooks'
import NavIcon from 'components/NavIcon/NavIcon'
import { MARK } from 'components/Logo/mark'
import SourceLink from 'components/SourceLink/SourceLink'
import { openRequestSong } from 'components/RequestSong/openRequestSong'
import styles from './TopBar.css'

const TopBar = () => {
  const { isAdmin, name } = useAppSelector(state => state.user)
  const isPlayerPresent = useAppSelector(state => state.status.isPlayerPresent)
  const linkClass = ({ isActive }: { isActive: boolean }) => clsx(styles.link, isActive && styles.active)

  return (
    <div className={styles.bar}>
      <NavLink to='/library' className={styles.brand} aria-label='Baylor Lab Karaoke'>
        <img src={MARK} alt='' />
        <span className={styles.wordmark}>
          <span>Karaoke</span>
          <span>Baylor Lab</span>
        </span>
      </NavLink>

      <nav className={styles.nav}>
        <NavLink to='/library' replace className={linkClass}>
          <NavIcon name='library' />
          Library
        </NavLink>
        <NavLink to='/account' replace className={linkClass}>
          <NavIcon name='settings' />
          Settings
        </NavLink>
        {isAdmin && (
          <NavLink to='/player' target='_blank' className={styles.link} title={isPlayerPresent ? 'A player is already open' : 'Open the player (on the TV)'}>
            <NavIcon name='player' />
            Player
            {isPlayerPresent && <span className={styles.live} aria-label='running' />}
          </NavLink>
        )}
      </nav>

      <div className={styles.end}>
        <button
          type='button'
          className={styles.request}
          onClick={() => openRequestSong()}
          title='Can’t find a song? Request it and Singarr looks for a karaoke version online and adds it to the library.'
        >
          <NavIcon name='mic' size={18} />
          <span>
            Request a song
            <small>Not in the library? We’ll find it</small>
          </span>
        </button>
        <SourceLink compact />
        {name && <div className={styles.user}>{name}</div>}
      </div>
    </div>
  )
}

export default TopBar
