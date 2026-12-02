// Baylor Lab: on a weak connection, say so instead of leaving taps looking ignored.
// socket.io holds anything sent while disconnected and delivers it once it's back.
import React, { useEffect, useState } from 'react'
import socket from 'lib/socket'
import styles from './ConnectionNotice.css'

const GRACE_MS = 2500 // brief blips (switching wifi/cell) don't need a notice

const ConnectionNotice = () => {
  const [down, setDown] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const lost = () => {
      clearTimeout(timer)
      timer = setTimeout(() => setDown(true), GRACE_MS)
    }
    const back = () => {
      clearTimeout(timer)
      setDown(false)
    }
    const online = () => {
      if (socket.connected) back()
    }
    socket.on('connect', back)
    socket.on('disconnect', lost)
    socket.on('connect_error', lost)
    window.addEventListener('offline', lost)
    window.addEventListener('online', online)
    if (socket.active && !socket.connected) lost()
    return () => {
      clearTimeout(timer)
      socket.off('connect', back)
      socket.off('disconnect', lost)
      socket.off('connect_error', lost)
      window.removeEventListener('offline', lost)
      window.removeEventListener('online', online)
    }
  }, [])

  if (!down) return null
  return (
    <div className={styles.notice} role='status' aria-live='polite'>
      <span className={styles.dot} />
      Reconnecting… anything you do will go through once you’re back
    </div>
  )
}

export default ConnectionNotice
