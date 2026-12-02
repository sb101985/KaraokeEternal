// Baylor Lab: live mic effects, for when the mic is plugged into the player computer
import React from 'react'
import InputCheckbox from 'components/InputCheckbox/InputCheckbox'
import Slider from 'components/Slider/Slider'
import useOptimisticValue from 'lib/useOptimisticValue'
import styles from './MicCtrl.css'
import { MicDevice, MicSettings, PlaybackOptions } from 'shared/types'

interface MicCtrlProps {
  mic: MicSettings
  micDevices: MicDevice[]
  micStatus: string
  onRequestOptions(opts: PlaybackOptions): void
}

const pct = (v: number) => `${Math.round(v * 100)}%`

const MicSlider = ({ id, label, value, max = 1, onChange }: {
  id: string
  label: string
  value: number
  max?: number
  onChange(v: number): void
}) => {
  const [display, setDisplay] = useOptimisticValue(value)
  return (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <label id={`label-mic-${id}`}>{label}</label>
        <span className={styles.value}>{pct(display)}</span>
      </div>
      <Slider
        min={0}
        max={max}
        step={0.01}
        value={display}
        onChange={(v: number) => {
          setDisplay(v)
          onChange(v)
        }}
        className={styles.slider}
        aria-labelledby={`label-mic-${id}`}
      />
    </div>
  )
}

const MicCtrl = ({ mic, micDevices, micStatus, onRequestOptions }: MicCtrlProps) => {
  const set = (m: Partial<MicSettings>) => onRequestOptions({ mic: m })
  const isOn = mic.isEnabled && micStatus === 'on'

  return (
    <div>
      <fieldset>
        <legend className={styles.legend}>
          <InputCheckbox
            label='Mic effects on the player'
            checked={mic.isEnabled}
            onChange={() => set({ isEnabled: !mic.isEnabled })}
          />
        </legend>

        <p className={styles.help}>
          For a mic plugged into the computer running the player. Leave this off when the mics go through a separate mixer or PA.
        </p>

        {mic.isEnabled && (
          <p className={isOn ? styles.statusOn : styles.statusWarn} aria-live='polite'>
            {isOn ? 'Mic is live' : (micStatus || 'Starting the mic…')}
          </p>
        )}

        {mic.isEnabled && (
          <>
            <div className={styles.field}>
              <label htmlFor='mic-device'>Microphone</label>
              <select
                id='mic-device'
                className={styles.select}
                value={micDevices.some(d => d.id === mic.deviceId) ? mic.deviceId : ''}
                onChange={e => set({ deviceId: e.target.value })}
              >
                <option value=''>Default microphone</option>
                {micDevices.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </div>

            <MicSlider id='volume' label='Mic volume' value={mic.volume} max={1.5} onChange={volume => set({ volume })} />
            <MicSlider id='reverb' label='Reverb' value={mic.reverb} onChange={reverb => set({ reverb })} />
            <MicSlider id='echo' label='Echo' value={mic.echo} onChange={echo => set({ echo })} />
            <MicSlider id='clarity' label='Voice clarity' value={mic.clarity} onChange={clarity => set({ clarity })} />

            <div className={styles.field}>
              <InputCheckbox
                label='Reduce background noise'
                checked={mic.isNoiseReduced}
                onChange={() => set({ isNoiseReduced: !mic.isNoiseReduced })}
              />
            </div>
          </>
        )}
      </fieldset>
    </div>
  )
}

export default MicCtrl
