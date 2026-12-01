// Baylor Lab: artist picture from Singarr (Deezer), with initials underneath as the fallback
import React, { useState } from 'react'
import clsx from 'clsx'
import styles from './ArtistAvatar.css'

const initials = (name: string) => {
  const words = name.replace(/^the\s+/i, '').match(/[\p{L}\p{N}]+/gu) ?? ['?']
  return (words.length > 1 && !/^\d+$/.test(words[0]) ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
}

const Picture = ({ name, big }: { name: string, big?: boolean }) => {
  const [state, setState] = useState<'loading' | 'ok' | 'none'>('loading')
  if (state === 'none') return null
  return (
    <img
      src={`singarr/public/artist-image?name=${encodeURIComponent(name)}${big ? '&size=big' : ''}`}
      alt=''
      loading='lazy'
      decoding='async'
      className={clsx(styles.picture, state === 'ok' && styles.loaded)}
      onLoad={() => setState('ok')}
      onError={() => setState('none')}
    />
  )
}

const ArtistAvatar = ({ name, size = 36, big, className }: { name: string, size?: number, big?: boolean, className?: string }) => (
  <div
    className={clsx(styles.avatar, className)}
    style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), fontSize: Math.round(size * 0.36) }}
    aria-hidden='true'
  >
    {initials(name)}
    <Picture key={name} name={name} big={big} />
  </div>
)

export default ArtistAvatar
