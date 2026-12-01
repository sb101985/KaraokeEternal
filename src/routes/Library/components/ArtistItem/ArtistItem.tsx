import React, { useState } from 'react'
import clsx from 'clsx'
import SongList from '../SongList/SongList'
import Icon from 'components/Icon/Icon'
import useToggleAnimation from 'lib/useToggleAnimation'
import styles from './ArtistItem.css'

interface ArtistItemProps {
  artistSongIds: number[]
  isExpanded: boolean
  name: string
  numStars: number
  onArtistClick: () => void
  starredSongs: number[]
  style?: object
  upcomingSongs: Set<number>
  currentSongId: number | undefined
}

// Baylor Lab: letter avatar instead of the folder icon
const initials = (name: string) => {
  const words = name.replace(/^the\s+/i, '').match(/[\p{L}\p{N}]+/gu) ?? ['?']
  return (words.length > 1 && !/^\d+$/.test(words[0]) ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
}

// picture from Singarr (Deezer); falls back to the initials underneath
const ArtistPicture = ({ name }: { name: string }) => {
  const [state, setState] = useState<'loading' | 'ok' | 'none'>('loading')
  if (state === 'none') return null
  return (
    <img
      src={`singarr/public/artist-image?name=${encodeURIComponent(name)}`}
      alt=''
      loading='lazy'
      decoding='async'
      className={clsx(styles.picture, state === 'ok' && styles.loaded)}
      onLoad={() => setState('ok')}
      onError={() => setState('none')}
    />
  )
}

const ArtistItem = ({
  artistSongIds,
  isExpanded,
  name,
  onArtistClick,
  starredSongs,
  style,
  upcomingSongs,
  currentSongId,
}: ArtistItemProps): React.ReactElement => {
  const isChildUpcoming = artistSongIds.some(songId =>
    upcomingSongs.has(songId) || currentSongId === songId,
  )
  const isChildStarred = artistSongIds.some(songId => starredSongs.includes(songId))
  const glow = useToggleAnimation(isChildUpcoming, styles.animateGlow)

  return (
    <div style={style} translate='no'>
      <div onClick={onArtistClick} className={clsx(styles.container, isChildStarred && styles.hasStarred)}>
        <div className={styles.avatar} aria-hidden='true'>
          {initials(name)}
          <ArtistPicture name={name} />
        </div>
        <div
          className={clsx(styles.name, isChildUpcoming && styles.isChildUpcoming, glow.className)}
          onAnimationEnd={glow.onAnimationEnd}
        >
          {name}
        </div>
        {isChildStarred && <Icon icon='STAR_FULL' className={styles.star} />}
        <div className={styles.count}>{artistSongIds.length}</div>
        <div className={clsx(styles.chevron, isExpanded && styles.open)}>
          <Icon icon='CHEVRON_DOWN' />
        </div>
      </div>

      {isExpanded && (
        <SongList
          songIds={artistSongIds}
          showArtist={false}
        />
      )}
    </div>
  )
}

export default ArtistItem
