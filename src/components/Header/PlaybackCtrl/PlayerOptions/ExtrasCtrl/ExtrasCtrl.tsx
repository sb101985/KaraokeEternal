// Baylor Lab: singer intro cards (Display tab) and background music (Audio tab)
import React from 'react'
import InputCheckbox from 'components/InputCheckbox/InputCheckbox'
import Slider from 'components/Slider/Slider'
import Button from 'components/Button/Button'
import useOptimisticValue from 'lib/useOptimisticValue'
import styles from '../MicCtrl/MicCtrl.css'
import { PlaybackOptions, PlayerExtras } from 'shared/types'

interface ExtrasCtrlProps {
  part: 'intro' | 'ambient'
  extras: PlayerExtras
  ambientNow: string
  onRequestOptions(opts: PlaybackOptions): void
}

const ExtrasCtrl = ({ part, extras, ambientNow, onRequestOptions }: ExtrasCtrlProps) => {
  const set = (e: Partial<PlayerExtras>) => onRequestOptions({ extras: e })
  const [secs, setSecs] = useOptimisticValue(extras.introSeconds)
  const [vol, setVol] = useOptimisticValue(extras.ambientVolume)

  if (part === 'intro') {
    return (
      <div>
        <fieldset>
          <legend className={styles.legend}>
            <InputCheckbox
              label='Singer intro cards'
              checked={extras.introEnabled}
              onChange={() => set({ introEnabled: !extras.introEnabled })}
            />
          </legend>
          <p className={styles.help}>
            Before each song, a full-screen card shows who’s up and counts down so they can grab the mic.
          </p>
          {extras.introEnabled && (
            <div className={styles.field}>
              <div className={styles.fieldHead}>
                <label id='label-intro-secs'>Countdown</label>
                <span className={styles.value}>
                  {secs}
                  {' '}
                  seconds
                </span>
              </div>
              <Slider
                min={3}
                max={30}
                step={1}
                value={secs}
                onChange={(v: number) => {
                  setSecs(v)
                  set({ introSeconds: v })
                }}
                className={styles.slider}
                aria-labelledby='label-intro-secs'
              />
            </div>
          )}
        </fieldset>
      </div>
    )
  }

  return (
    <div>
      <fieldset>
        <legend className={styles.legend}>
          <InputCheckbox
            label='Background music'
            checked={extras.ambientEnabled}
            onChange={() => set({ ambientEnabled: !extras.ambientEnabled })}
          />
        </legend>
        <p className={styles.help}>
          Popular songs from the music library play when nobody’s singing, and fade out when the next song starts.
        </p>
        {extras.ambientEnabled && (
          <>
            {ambientNow && (
              <p className={styles.statusOn} aria-live='polite'>
                ♪
                {' '}
                {ambientNow}
              </p>
            )}
            <div className={styles.field}>
              <div className={styles.fieldHead}>
                <label id='label-ambient-vol'>Music volume</label>
                <span className={styles.value}>{`${Math.round(vol * 100)}%`}</span>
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
                aria-labelledby='label-ambient-vol'
              />
            </div>
            {ambientNow && (
              <Button variant='default' onClick={() => onRequestOptions({ ambientSkip: true })}>Skip this song</Button>
            )}
          </>
        )}
      </fieldset>
    </div>
  )
}

export default ExtrasCtrl
