// Baylor Lab: the player window stays open for days, so it checks for a new version of the site
// and offers a reload (never automatic: a reload mid-party would need a click to get sound back)
import React, { useEffect, useState } from 'react'
import styles from './UpdateNotice.css'

const CHECK_MS = 5 * 60 * 1000
const bundleOf = (html: string) => html.match(/main\.[0-9a-f]{8,}\.js/)?.[0] ?? null

const UpdateNotice = ({ canShow }: { canShow: boolean }) => {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const mine = bundleOf([...document.scripts].map(s => s.src).join(' '))
    if (!mine) return
    const check = async () => {
      try {
        const res = await fetch(document.baseURI, { cache: 'no-store', credentials: 'same-origin' })
        const latest = bundleOf(await res.text())
        if (latest && latest !== mine) setReady(true)
      } catch { /* offline: try again later */ }
    }
    const t = window.setInterval(check, CHECK_MS)
    return () => clearInterval(t)
  }, [])

  if (!ready || !canShow) return null
  return (
    <button type='button' className={styles.notice} onClick={() => window.location.reload()}>
      A new version of Baylor Lab Karaoke is ready —
      {' '}
      <b>click to update the player</b>
    </button>
  )
}

export default UpdateNotice
