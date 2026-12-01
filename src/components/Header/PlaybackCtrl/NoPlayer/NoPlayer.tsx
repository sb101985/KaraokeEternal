import React from 'react'
import openPlayerWindow from 'lib/openPlayerWindow'
import { Link } from 'react-router'
import NavIcon from 'components/NavIcon/NavIcon'
import styles from './NoPlayer.css'

const NoPlayer = () => (
  <div className={styles.container}>
    <NavIcon name='player' size={18} />
    <span className={styles.msg}>The player isn’t open</span>
    <Link to='/player' target='_blank' onClick={openPlayerWindow} className={styles.launch}>Open player</Link>
  </div>
)

export default NoPlayer
