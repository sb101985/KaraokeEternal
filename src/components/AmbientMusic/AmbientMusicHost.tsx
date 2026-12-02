// Baylor Lab: shows the background-music panel when asked (bottom bar, queue menu)
import React, { useEffect, useState } from 'react'
import AmbientMusicModal from './AmbientMusicModal'
import { AMBIENT_MUSIC_EVENT } from './openAmbientMusic'

const AmbientMusicHost = () => {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(AMBIENT_MUSIC_EVENT, onOpen)
    return () => window.removeEventListener(AMBIENT_MUSIC_EVENT, onOpen)
  }, [])
  return open ? <AmbientMusicModal onClose={() => setOpen(false)} /> : null
}

export default AmbientMusicHost
