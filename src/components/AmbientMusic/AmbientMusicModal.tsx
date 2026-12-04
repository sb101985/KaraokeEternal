// Baylor Lab: background music — on/off, which playlist, volume, explicit songs, what's playing
import React, { useEffect, useState } from 'react'
import clsx from 'clsx'
import Modal from 'components/Modal/Modal'
import Button from 'components/Button/Button'
import Slider from 'components/Slider/Slider'
import useOptimisticValue from 'lib/useOptimisticValue'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { requestOptions } from 'store/modules/status'
import { EXTRAS_DEFAULTS, type PlayerExtras } from 'shared/types'
import styles from './AmbientMusic.css'

interface Source { id: string, label: string, group: 'mix' | 'party' | 'plex', count: number }

const AmbientMusicModal = ({ onClose }: { onClose: () => void }) => {
  const dispatch = useAppDispatch()
  const status = useAppSelector(state => state.status)
  const extras = status.extras ?? EXTRAS_DEFAULTS
  const [sources, setSources] = useState<Source[] | null>(null)
  const [hasPlex, setHasPlex] = useState(true)
  const [vol, setVol] = useOptimisticValue(extras.ambientVolume)

  useEffect(() => {
    const ctl = new AbortController()
    const load = async () => {
      try {
        const r = await fetch('singarr/public/ambient/sources', { credentials: 'same-origin', signal: ctl.signal })
        if (!r.ok) throw new Error(String(r.status))
        const d = await r.json() as { sources: Source[], plex: boolean }
        setSources(d.sources)
        setHasPlex(d.plex)
      } catch {
        if (!ctl.signal.aborted) setSources([])
      }
    }
    load()
    return () => ctl.abort()
  }, [])

  const set = (e: Partial<PlayerExtras>) => dispatch(requestOptions({ extras: e }))
  const on = extras.ambientEnabled
  const noPlayer = !status.isPlayerPresent
  const current = sources?.find(s => s.id === extras.ambientSource)

  const group = (g: Source['group']) => (sources ?? []).filter(s => s.group === g)

  const renderSource = (s: Source) => (
    <button
      key={s.id}
      type='button'
      className={clsx(styles.source, s.id === extras.ambientSource && styles.picked)}
      onClick={() => set({ ambientSource: s.id })}
      disabled={noPlayer || s.count === 0}
      aria-pressed={s.id === extras.ambientSource}
    >
      <span className={styles.radio} aria-hidden />
      <span className={styles.sourceName}>{s.label}</span>
      <span className={styles.count}>{s.count ? `${s.count} songs` : 'empty'}</span>
    </button>
  )

  return (
    <Modal title='Background music' onClose={onClose} className={styles.modal} buttons={<Button variant='primary' onClick={onClose}>Done</Button>}>
      {noPlayer && (
        <p className={styles.notice}>Open the player first — the music plays from the player computer.</p>
      )}

      <button
        type='button'
        className={clsx(styles.switchRow, on && styles.switchOn)}
        onClick={() => set({ ambientEnabled: !on })}
        disabled={noPlayer}
        aria-pressed={on}
      >
        <span className={styles.switch} aria-hidden><i /></span>
        <span>
          <strong>{on ? 'On' : 'Off'}</strong>
          <em>Plays when nobody’s singing and fades out when the next song starts.</em>
        </span>
      </button>

      {on && (
        <div className={styles.now}>
          {status.ambientNow
            ? (
                <>
                  <div className={styles.nowLabel}>Now playing</div>
                  <div className={styles.nowTitle}>{status.ambientNow}</div>
                  {!!status.ambientNext?.length && (
                    <div className={styles.next}>
                      Then:
                      {' '}
                      {status.ambientNext.join(' · ')}
                    </div>
                  )}
                  <Button variant='default' className={styles.skip} onClick={() => dispatch(requestOptions({ ambientSkip: true }))}>Skip song</Button>
                </>
              )
            : status.ambientBlocked
              ? <div className={styles.next}>The player’s browser is blocking sound until someone clicks the player screen once. To stop this happening, allow autoplay (audio and video) for this site in that browser’s site settings.</div>
              : <div className={styles.next}>Waiting — music starts when the queue is empty or between singers.</div>}
        </div>
      )}

      <div className={styles.section}>Playlist</div>
      {sources === null && <p className={styles.next}>Loading playlists…</p>}
      {sources?.length === 0 && <p className={styles.next}>Singarr isn’t responding, so the playlists can’t be shown right now.</p>}
      {group('mix').length > 0 && <div className={styles.sources}>{group('mix').map(renderSource)}</div>}
      {group('party').length > 0 && (
        <>
          <div className={styles.subsection}>Party mixes</div>
          <div className={styles.sources}>{group('party').map(renderSource)}</div>
        </>
      )}
      {group('plex').length > 0 && (
        <>
          <div className={styles.subsection}>Your Plex playlists</div>
          <div className={styles.sources}>{group('plex').map(renderSource)}</div>
        </>
      )}
      {sources !== null && sources.length > 0 && !hasPlex && (
        <p className={styles.hint}>To use your Plex playlists here, add a Plex token in Settings → Singarr → Settings.</p>
      )}
      {current && current.group !== 'plex' && (
        <p className={styles.hint}>
          Party mixes are the best-known songs in your music library, by popularity, mixed so artists and decades alternate.
          {current.group === 'party' && ' They’re playlists in Plex too, so you can edit them there or play them in Plexamp.'}
        </p>
      )}

      <div className={styles.section}>Options</div>
      <div className={styles.field}>
        <div className={styles.fieldHead}>
          <label id='label-amb-vol'>Volume</label>
          <span>{`${Math.round(vol * 100)}%`}</span>
        </div>
        <Slider
          min={0}
          max={1}
          step={0.01}
          value={vol}
          onChange={(v: number) => {
            setVol(v)
            set({ ambientVolume: v })
          }}
          className={styles.slider}
          aria-labelledby='label-amb-vol'
          disabled={noPlayer}
        />
      </div>
      <label className={styles.check}>
        <input type='checkbox' checked={extras.ambientShuffle ?? true} disabled={noPlayer} onChange={() => set({ ambientShuffle: !(extras.ambientShuffle ?? true) })} />
        Shuffle
      </label>
      <label className={styles.check}>
        <input type='checkbox' checked={extras.ambientClean} disabled={noPlayer} onChange={() => set({ ambientClean: !extras.ambientClean })} />
        Leave out explicit songs
      </label>
    </Modal>
  )
}

export default AmbientMusicModal
