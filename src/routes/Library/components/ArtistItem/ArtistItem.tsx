import React, { useMemo } from 'react'
import clsx from 'clsx'
import SongList from '../SongList/SongList'
import Icon from 'components/Icon/Icon'
import ArtistAvatar from 'components/ArtistAvatar/ArtistAvatar'
import useToggleAnimation from 'lib/useToggleAnimation'
import styles from './ArtistItem.css'

interface ArtistItemProps {
  artistId?: number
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

const ArtistItem = ({
  artistId,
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
  // Baylor Lab: your starred songs first
  const songIds = useMemo(() => {
    if (!isChildStarred) return artistSongIds
    const starred = new Set(starredSongs)
    return [...artistSongIds.filter(id => starred.has(id)), ...artistSongIds.filter(id => !starred.has(id))]
  }, [artistSongIds, starredSongs, isChildStarred])
  const glow = useToggleAnimation(isChildUpcoming, styles.animateGlow)

  return (
    <div style={style} translate='no'>
      <div onClick={onArtistClick} className={clsx(styles.container, isChildStarred && styles.hasStarred)}>
        <ArtistAvatar name={name} className={styles.avatar} />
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
          songIds={songIds}
          showArtist={false}
          groupArtistId={artistId}
        />
      )}
    </div>
  )
}

export default ArtistItem
