// Baylor Lab: one Settings page — sections on the left (desktop) or as tabs (phone)
import React, { useEffect, useRef } from 'react'
import clsx from 'clsx'
import { useSearchParams } from 'react-router'
import combinedReducer from 'store/reducers'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { fetchAccount } from 'store/modules/user'
import NavIcon from 'components/NavIcon/NavIcon'
import usersReducer, { sliceInjectNoOp } from '../../modules/users'
import About from '../../components/About/About'
import Account from '../../components/Account/Account'
import PathPrefs from '../../components/Prefs/PathPrefs/PathPrefs'
import PlayerPrefs from '../../components/Prefs/PlayerPrefs/PlayerPrefs'
import ProviderPrefs from '../../components/Prefs/ProviderPrefs/ProviderPrefs'
import Rooms from '../../components/Rooms/Rooms'
import Singarr from '../../components/Singarr/Singarr'
import Users from '../../components/Users/Users'
import styles from './SignedInView.css'

interface Section { id: string, label: string, icon: string, admin?: boolean, render: () => React.ReactElement }

const SECTIONS: Section[] = [
  { id: 'account', label: 'My account', icon: 'account', render: () => <Account /> },
  { id: 'rooms', label: 'Rooms', icon: 'rooms', admin: true, render: () => <Rooms /> },
  { id: 'users', label: 'Users', icon: 'users', admin: true, render: () => <Users /> },
  { id: 'library', label: 'Library', icon: 'library', admin: true, render: () => <PathPrefs /> },
  { id: 'player', label: 'Player', icon: 'player', admin: true, render: () => <PlayerPrefs /> },
  { id: 'providers', label: 'Providers', icon: 'sliders', admin: true, render: () => <ProviderPrefs /> },
  { id: 'singarr', label: 'Singarr', icon: 'mic', admin: true, render: () => <Singarr /> },
  { id: 'about', label: 'About', icon: 'info', render: () => <About /> },
]

const SignedInView = () => {
  const { isAdmin } = useAppSelector(state => state.user)
  const sliceExists = !!useAppSelector(state => state.users)
  const dispatch = useAppDispatch()
  const [params, setParams] = useSearchParams()

  if (isAdmin && !sliceExists) {
    combinedReducer.inject({ reducerPath: 'users', reducer: usersReducer })
    dispatch(sliceInjectNoOp()) // update store with new slice
  }

  // once per mount
  useEffect(() => {
    (async () => dispatch(fetchAccount()))()
  }, [dispatch])

  const sections = SECTIONS.filter(s => !s.admin || isAdmin)
  const current = sections.find(s => s.id === params.get('section')) ?? sections[0]

  // phones show the sections as a sideways strip: keep the open one in view
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = navRef.current
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav && el && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = el.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2
    }
  }, [current.id])

  const select = (id: string) => {
    const next = new URLSearchParams(params)
    next.set('section', id)
    setParams(next, { replace: true })
  }

  return (
    <div className={styles.layout}>
      <nav className={styles.nav} aria-label='Settings' ref={navRef}>
        <h1 className={styles.title}>Settings</h1>
        {sections.map(s => (
          <button
            key={s.id}
            type='button'
            className={clsx(styles.item, s.id === current.id && styles.active)}
            aria-current={s.id === current.id ? 'page' : undefined}
            onClick={() => select(s.id)}
          >
            <NavIcon name={s.icon} size={18} />
            <span>{s.label}</span>
          </button>
        ))}
      </nav>

      <section className={styles.content} key={current.id}>
        {current.render()}
      </section>
    </div>
  )
}

export default SignedInView
