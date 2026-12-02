// Baylor Lab: ask Singarr (on Viper) to find a karaoke version of a song that isn't in the library
import React, { useCallback, useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import Modal from 'components/Modal/Modal'
import Button from 'components/Button/Button'
import { useAppSelector } from 'store/hooks'
import { OPEN_EVENT, type RequestPrefill } from './openRequestSong'
import styles from './RequestSong.css'

const API = '/singarr/public'
const LS_KEY = 'kk-requests'
const DONE = ['done', 'exists', 'notfound', 'failed', 'rejected']

interface Req { id: number, artist: string, title: string, status: string, detail?: string }

const STATUS: Record<string, [string, string]> = {
  pending: ['Queued', ''],
  searching: ['Searching', ''],
  downloading: ['Downloading', ''],
  done: ['Added', 'ok'],
  exists: ['Already here', 'ok'],
  review: ['Being checked', 'wait'],
  notfound: ['Not found', 'bad'],
  failed: ['Failed', 'bad'],
  rejected: ['Not added', 'bad'],
}

const load = (): Req[] => {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '[]')
  } catch {
    return []
  }
}

const save = (l: Req[]) => {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(l.slice(0, 15)))
  } catch { /* private mode */ }
}

/** mounted once (CoreLayout); listens for openRequestSong() */
export const RequestSongHost = () => {
  const [prefill, setPrefill] = useState<RequestPrefill | null>(null)

  useEffect(() => {
    const onOpen = (e: Event) => setPrefill((e as CustomEvent).detail || {})
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_EVENT, onOpen)
  }, [])

  return prefill ? <RequestSong prefill={prefill} onClose={() => setPrefill(null)} /> : null
}

const RequestSong = ({ prefill, onClose }: { prefill: RequestPrefill, onClose: () => void }) => {
  const isVersion = !!prefill.version
  const userName = useAppSelector(state => state.user.name)
  const [artist, setArtist] = useState(prefill.artist ?? '')
  const [title, setTitle] = useState(prefill.title ?? '')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [mine, setMine] = useState<Req[]>(load)
  const mineRef = useRef(mine)
  useEffect(() => {
    mineRef.current = mine
  }, [mine])

  const refresh = useCallback(async () => {
    const list = [...mineRef.current]
    let changed = false
    await Promise.all(list.filter(r => !DONE.includes(r.status)).map(async (r) => {
      try {
        const x = await (await fetch(`${API}/request/${r.id}`)).json()
        if (x.status && x.status !== r.status) {
          Object.assign(r, x)
          changed = true
        }
      } catch { /* offline */ }
    }))
    if (changed) {
      save(list)
      setMine(list)
    }
  }, [])

  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 5000)
    return () => clearInterval(t)
  }, [refresh])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!artist.trim() || !title.trim()) {
      setMsg('Enter both the artist and the song.')
      return
    }
    setBusy(true)
    setMsg('Sending…')
    try {
      const r = await fetch(`${API}/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artist: artist.trim(), title: title.trim(), name: userName ?? '', version: isVersion }),
      })
      const x = await r.json()
      if (!r.ok) throw new Error(x.detail || 'Something went wrong')
      setMsg(x.status === 'exists'
        ? `${x.message} — search the library for it.`
        : isVersion
          ? 'Got it! Stephen will pick a different version, and it replaces the one in the library.'
          : 'Got it! It usually shows up within a couple of minutes.')
      const list = [{ id: x.id, artist: artist.trim(), title: title.trim(), status: x.status, detail: x.message }, ...mine.filter(q => q.id !== x.id)]
      save(list)
      setMine(list)
      setArtist('')
      setTitle('')
    } catch (err) {
      setMsg((err as Error).message || 'Requests aren’t available right now.')
    }
    setBusy(false)
  }

  return (
    <Modal title={isVersion ? 'Request a different version' : 'Request a song'} onClose={onClose} className={styles.modal}>
      <p className={styles.intro}>
        {isVersion
          ? 'Not happy with the karaoke version in the library? Ask for another one and it’ll replace this one once it’s picked.'
          : 'Can’t find it in the library? Ask for it and a karaoke version will be added — usually within a couple of minutes.'}
      </p>
      <form onSubmit={submit}>
        <label className={styles.label} htmlFor='kk-artist'>Artist</label>
        <input id='kk-artist' type='text' autoComplete='off' placeholder='e.g. Journey' value={artist} onChange={e => setArtist(e.target.value)} autoFocus={!artist} />
        <label className={styles.label} htmlFor='kk-title'>Song</label>
        <input id='kk-title' type='text' autoComplete='off' placeholder='e.g. Don’t Stop Believin’' value={title} onChange={e => setTitle(e.target.value)} />
        <div className={styles.row}>
          <Button type='button' variant='default' onClick={onClose}>Close</Button>
          <Button type='submit' variant='primary' disabled={busy}>Request</Button>
        </div>
      </form>
      {msg && <div className={styles.msg}>{msg}</div>}

      {mine.length > 0 && (
        <div className={styles.list}>
          <div className={styles.label}>Your requests</div>
          {mine.map((r) => {
            const [label, tone] = STATUS[r.status] ?? [r.status, '']
            return (
              <div key={r.id} className={styles.item}>
                <div>
                  {r.artist}
                  {' – '}
                  {r.title}
                  {r.detail && ['done', 'notfound', 'exists'].includes(r.status) && <small>{r.detail}</small>}
                </div>
                <span className={clsx(styles.status, tone && styles[tone])}>{label}</span>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

export default RequestSong
