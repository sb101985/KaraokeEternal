// Baylor Lab: "Who's singing?" when an admin adds a song to the queue
import React, { useEffect, useState } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import SingerModal from 'routes/Queue/components/SingerModal/SingerModal'
import { queueSong } from 'routes/Queue/modules/queue'
import { QUEUE_SINGER_EVENT } from './openQueueSinger'

const QueueSingerHost = () => {
  const dispatch = useAppDispatch()
  const [songId, setSongId] = useState<number | null>(null)
  const song = useAppSelector(state => (songId === null ? undefined : state.songs.entities[songId]))
  const artist = useAppSelector(state => (song ? state.artists.entities[song.artistId]?.name : ''))

  useEffect(() => {
    const onOpen = (e: Event) => setSongId((e as CustomEvent<{ songId: number }>).detail.songId)
    window.addEventListener(QUEUE_SINGER_EVENT, onOpen)
    return () => window.removeEventListener(QUEUE_SINGER_EVENT, onOpen)
  }, [])

  if (songId === null || !song) return null

  return (
    <SingerModal
      title={song.title}
      artist={artist ?? ''}
      actionLabel='Add to queue'
      onPick={choice => dispatch(queueSong(songId, choice))}
      onClose={() => setSongId(null)}
    />
  )
}

export default QueueSingerHost
