// Baylor Lab: brand mark + wordmark (replaces the neon Karaoke Eternal logo)
import React from 'react'
import clsx from 'clsx'
import styles from './Logo.css'

interface LogoProps {
  className?: string
}

const MARK = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Baylor Lab logo"> <defs> <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"> <stop offset="0" stop-color="#16213a"/><stop offset="1" stop-color="#0a0f1c"/> </linearGradient> <linearGradient id="g" gradientUnits="userSpaceOnUse" x1="60" y1="30" x2="460" y2="400"> <stop offset="0" stop-color="#7dd3fc"/><stop offset=".5" stop-color="#91affb"/><stop offset="1" stop-color="#a78bfa"/> </linearGradient> <linearGradient id="gb" x1="0" y1="0" x2="1" y2="0"> <stop offset="0" stop-color="#93dcfd"/><stop offset="1" stop-color="#b6a2fb"/> </linearGradient> <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"> <feGaussianBlur stdDeviation="9" result="b"/> <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge> </filter> </defs> <rect x="6" y="6" width="500" height="500" rx="112" fill="url(#bg)"/> <rect x="6" y="6" width="500" height="500" rx="112" fill="none" stroke="url(#g)" stroke-opacity=".5" stroke-width="3"/> <g filter="url(#glow)" stroke="url(#g)" stroke-linecap="round" stroke-linejoin="round" fill="none"> <circle cx="282" cy="62" r="11" stroke-width="9"/> <circle cx="236" cy="42" r="7" stroke-width="8"/> <path d="M188 104 H324" stroke-width="22"/> <path d="M214 104 V196 L106 352 Q86 384 124 386 H388 Q426 384 406 352 L298 196 V104" stroke-width="22"/> </g> <text x="256" y="356" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="112" letter-spacing="-4" fill="url(#g)" filter="url(#glow)">BL</text> <rect x="116" y="412" width="280" height="54" rx="27" fill="url(#gb)"/> <text x="256" y="448.5" text-anchor="middle" font-family="Manrope,system-ui,sans-serif" font-weight="800" font-size="25" letter-spacing="6" fill="#0b1220">BAYLOR LAB</text> </svg>')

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
