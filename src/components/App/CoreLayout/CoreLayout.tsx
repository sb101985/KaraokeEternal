import React, { useEffect, useState } from 'react'
import { useMatch } from 'react-router'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import useResizeObserver from 'lib/useResizeObserver'
// global stylesheets should be imported before any
// components that will import their own modular css
import '../../../styles/global.css'
import Button from 'components/Button/Button'
import Header from 'components/Header/Header'
import TopBar from 'components/TopBar/TopBar'
import NowPlayingBar from 'components/NowPlayingBar/NowPlayingBar'
import QueueHeader from 'components/QueueHeader/QueueHeader'
import ShortcutsHost from 'components/Shortcuts/ShortcutsHost'
import Navigation from 'components/Navigation/Navigation'
import Modal from 'components/Modal/Modal'
import ProviderInfoHost from 'components/ProviderInfo/ProviderInfoHost'
import SongInfo from 'components/SongInfo/SongInfo'
import Spinner from 'components/Spinner/Spinner'
import Routes from '../Routes/Routes'
import QueueView from 'routes/Queue/views/QueueView'
import { RequestSongHost } from 'components/RequestSong/RequestSong'
import QueueSingerHost from 'components/QueueSinger/QueueSingerHost'
import AmbientMusicHost from 'components/AmbientMusic/AmbientMusicHost'
import ConnectionNotice from 'components/ConnectionNotice/ConnectionNotice'
import { clearErrorMessage, setFooterHeight, setHeaderHeight, getDockWidth, isDesktopWidth, windowResize } from 'store/modules/ui'
import { applyScreenScale, viewportSize } from 'lib/screenScale'
import styles from './CoreLayout.css'

const TOPBAR_HEIGHT = 64

const CoreLayout = () => {
  const isPlayerRoute = useMatch('/player')
  const isLibraryRoute = useMatch('/library')
  const dispatch = useAppDispatch()
  const isSignedIn = useAppSelector(state => state.user.userId !== null)
  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const [headerEl, setHeaderEl] = useState<HTMLDivElement | null>(null)
  const [navEl, setNavEl] = useState<HTMLDivElement | null>(null)
  const [rawHeaderHeight, setRawHeaderHeight] = useState(0)

  useResizeObserver({
    onResize: ({ height }) => { setRawHeaderHeight(height ?? 0) },
    element: headerEl,
  })

  useResizeObserver({
    onResize: ({ height }) => { dispatch(setFooterHeight(height)) },
    element: navEl,
  })

  // Baylor Lab: wide-screen scaling is off on the player; re-check when moving to or from it
  useEffect(() => {
    applyScreenScale()
    dispatch(windowResize(viewportSize()))
  }, [dispatch, isPlayerRoute])

  const ui = useAppSelector(state => state.ui)
  const closeError = () => dispatch(clearErrorMessage())

  // Baylor Lab: desktop = library on the left, queue docked on the right
  const dockWidth = isSignedIn && isLibraryRoute ? getDockWidth(ui.innerWidth) : 0
  useEffect(() => {
    document.documentElement.style.setProperty('--dock-width', dockWidth + 'px')
    document.documentElement.classList.toggle('is-docked', dockWidth > 0)
  }, [dockWidth])

  // Baylor Lab: desktop = menu bar across the top instead of tabs at the bottom
  const hasTopBar = isSignedIn && !isPlayerRoute && isDesktopWidth(ui.innerWidth)
  const topBarHeight = hasTopBar ? TOPBAR_HEIGHT : 0
  const hasBottomNav = isSignedIn && !isPlayerRoute && !hasTopBar
  useEffect(() => {
    document.documentElement.style.setProperty('--topbar-height', topBarHeight + 'px')
    dispatch(setHeaderHeight(rawHeaderHeight + topBarHeight))
  }, [dispatch, rawHeaderHeight, topBarHeight])
  useEffect(() => {
    if (!hasBottomNav && !hasTopBar) dispatch(setFooterHeight(0))
  }, [dispatch, hasBottomNav, hasTopBar])
  useEffect(() => {
    document.documentElement.style.setProperty('--footer-height', ui.footerHeight + 'px')
  }, [ui.footerHeight])

  return (
    <ProviderInfoHost>
      {hasTopBar && <TopBar />}
      <Header ref={setHeaderEl} />

      <React.Suspense fallback={<Spinner />}>
        <Routes />
      </React.Suspense>

      {dockWidth > 0 && (
        <aside className={styles.dock} style={{ width: dockWidth }} aria-label='Queue'>
          <QueueHeader className={styles.dockTitle} />
          <QueueView docked />
        </aside>
      )}

      {hasBottomNav && <Navigation ref={setNavEl} />}
      {hasTopBar && <NowPlayingBar ref={setNavEl} />}
      {hasTopBar && <ShortcutsHost />}

      {isSignedIn && <ConnectionNotice />}
      <SongInfo />
      {isSignedIn && <RequestSongHost />}
      {isSignedIn && <QueueSingerHost />}
      {isAdmin && <AmbientMusicHost />}

      {ui.isErrored && (
        <Modal
          title='Oops...'
          onClose={closeError}
          buttons={<Button variant='primary' onClick={closeError}>OK</Button>}
        >
          <p style={{ WebkitUserSelect: 'text', userSelect: 'text' }}>
            {ui.errorMessage}
          </p>
        </Modal>
      )}
    </ProviderInfoHost>
  )
}

export default CoreLayout
