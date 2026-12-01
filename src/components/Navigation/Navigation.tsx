// Baylor Lab: phone/tablet tab bar with labels (desktop uses the TopBar instead)
import React from 'react'
import clsx from 'clsx'
import { NavLink } from 'react-router'
import NavIcon from 'components/NavIcon/NavIcon'
import styles from './Navigation.css'

const TABS = [
  { to: '/library', icon: 'library', label: 'Songs' },
  { to: '/queue', icon: 'queue', label: 'Queue' },
  { to: '/account', icon: 'settings', label: 'Settings' },
]

const Navigation = ({ ref }: { ref?: React.Ref<HTMLDivElement> }) => (
  <nav className={clsx(styles.container, 'bg-blur')} ref={ref}>
    {TABS.map(t => (
      <NavLink key={t.to} to={t.to} replace className={({ isActive }) => clsx(styles.tab, isActive && styles.active)}>
        <span className={styles.icon}><NavIcon name={t.icon} size={22} /></span>
        <span className={styles.label}>{t.label}</span>
      </NavLink>
    ))}
  </nav>
)

export default Navigation
