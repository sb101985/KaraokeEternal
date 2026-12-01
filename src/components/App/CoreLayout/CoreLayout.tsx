import React, { useEffect, useState } from 'react'
import { useMatch } from 'react-router'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import useResizeObserver from 'lib/useResizeObserver'
// global stylesheets should be imported before any
// components that will import their own modular css
import '../../../styles/global.css'
import Button from 'components/Button/Button'
import Header from 'components/Header/Header'
import Navigation from 'components/Navigation/Navigation'
import Modal from 'components/Modal/Modal'
import ProviderInfoHost from 'components/ProviderInfo/ProviderInfoHost'
import SongInfo from 'components/SongInfo/SongInfo'
import Spinner from 'components/Spinner/Spinner'
import Routes from '../Routes/Routes'
import QueueView from 'routes/Queue/views/QueueView'
import { RequestSongHost } from 'components/RequestSong/RequestSong'
import { clearErrorMessage, setFooterHeight, setHeaderHeight, getDockWidth } from 'store/modules/ui'
import styles from './CoreLayout.css'

const CoreLayout = () => {
  const isPlayerRoute = useMatch('/player')
  const isLibraryRoute = useMatch('/library')
  const dispatch = useAppDispatch()
  const isSignedIn = useAppSelector(state => state.user.userId !== null)
  const [headerEl, setHeaderEl] = useState<HTMLDivElement | null>(null)
  const [navEl, setNavEl] = useState<HTMLDivElement | null>(null)

  useResizeObserver({
    onResize: ({ height }) => { dispatch(setHeaderHeight(height)) },
    element: headerEl,
  })

  useResizeObserver({
    onResize: ({ height }) => { dispatch(setFooterHeight(height)) },
    element: navEl,
  })

  const ui = useAppSelector(state => state.ui)
  const closeError = () => dispatch(clearErrorMessage())

  // Baylor Lab: desktop = library on the left, queue docked on the right
  const dockWidth = isSignedIn && isLibraryRoute ? getDockWidth(ui.innerWidth) : 0
  useEffect(() => {
    document.documentElement.style.setProperty('--dock-width', dockWidth + 'px')
    document.documentElement.classList.toggle('is-docked', dockWidth > 0)
  }, [dockWidth])

  return (
    <ProviderInfoHost>
      <Header ref={setHeaderEl} />

      <React.Suspense fallback={<Spinner />}>
        <Routes />
      </React.Suspense>

      {dockWidth > 0 && (
        <aside className={styles.dock} style={{ width: dockWidth }} aria-label='Queue'>
          <div className={styles.dockTitle}>Queue</div>
          <QueueView docked />
        </aside>
      )}

      {isSignedIn && !isPlayerRoute && <Navigation ref={setNavEl} isDocked={dockWidth > 0} />}

      <SongInfo />
      {isSignedIn && <RequestSongHost />}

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
