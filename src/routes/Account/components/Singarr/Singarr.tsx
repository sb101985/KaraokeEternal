// Baylor Lab: Singarr (song requests, wanted list, library upkeep, artist names) inside the admin settings
import React, { useEffect, useRef, useState } from 'react'
import Panel from 'components/Panel/Panel'
import styles from './Singarr.css'

const SRC = 'singarr/?embed'

const Singarr = () => {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(420)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frameRef.current?.contentWindow) return
      const h = Number(e.data?.singarrHeight)
      if (h > 0) setHeight(Math.ceil(h) + 4)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  const onLoad = () => {
    try {
      // a 401/502 text response has no app inside it
      setFailed(!frameRef.current?.contentDocument?.querySelector('main'))
    } catch {
      setFailed(true)
    }
  }

  const retry = () => {
    setFailed(false)
    if (frameRef.current) frameRef.current.src = SRC
  }

  return (
    <Panel
      title='Singarr'
      contentClassName={styles.content}
      titleComponent={(
        <a className={styles.open} href='singarr/' target='_blank' rel='noreferrer'>
          Open full page ↗
        </a>
      )}
    >
      <>
        <p className={styles.intro}>
          Song requests, the wanted list, library tidy-up and artist names.
        </p>
        {failed && (
          <p className={styles.error}>
            Singarr isn’t responding right now.
            {' '}
            <button type='button' className={styles.retry} onClick={retry}>Try again</button>
          </p>
        )}
        <iframe
          ref={frameRef}
          src={SRC}
          title='Singarr'
          className={styles.frame}
          style={{ height, display: failed ? 'none' : undefined }}
          onLoad={onLoad}
        />
      </>
    </Panel>
  )
}

export default Singarr
