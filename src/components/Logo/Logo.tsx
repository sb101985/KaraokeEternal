// Baylor Lab: brand mark + wordmark (replaces the neon Karaoke Eternal logo)
import React from 'react'
import clsx from 'clsx'
import { MARK } from './mark'
import styles from './Logo.css'

interface LogoProps {
  className?: string
}


const Logo = (props: LogoProps) => (
  <div className={clsx(styles.container, props.className)} role='img' aria-label='Baylor Lab Karaoke'>
    <img className={styles.mark} src={MARK} alt='' />
    <div className={styles.wordmark} aria-hidden='true'>
      <span className={styles.top}>Baylor Lab</span>
      <span className={styles.bottom}>Karaoke</span>
    </div>
  </div>
)

export default Logo
