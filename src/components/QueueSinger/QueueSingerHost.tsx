// Baylor Lab: "Who's singing?" when an admin adds a song to the queue
import React, { useEffect, useState } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import SingerModal from 'routes/Queue/components/SingerModal/SingerModal'
import { queueSong } from 'routes/Queue/modules/queue'
import { QUEUE_SINGER_EVENT } from './openQueueSinger'

const QueueSingerHost = () => {
  const dispatch = useAppDispatch()
  const [songId, setSongId] = useState<number | null>(null)
  const isAdmin = useAppSelector(state => state.user.isAdmin)
  const [isDuet, setIsDuet] = useState(false)
  const song = useAppSelector(state => (songId === null ? undefined : state.songs.entities[songId]))
  const artist = useAppSelector(state => (song ? state.artists.entities[song.artistId]?.name : ''))

  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ songId: number, duet?: boolean }>).detail
      setIsDuet(!!d.duet)
      setSongId(d.songId)
    }
    window.addEventListener(QUEUE_SINGER_EVENT, onOpen)
    return () => window.removeEventListener(QUEUE_SINGER_EVENT, onOpen)
  }, [])

  if (songId === null || !song) return null

  return (
    <SingerModal
      title={song.title}
      artist={artist ?? ''}
      actionLabel='Add to queue'
      mode={isDuet && !isAdmin ? 'partner' : 'singer'}
      startAsDuet={isDuet}
      onPick={(choice, duet) => dispatch(queueSong(songId, choice, duet))}
      onClose={() => setSongId(null)}
    />
  )
}

export default QueueSingerHost
