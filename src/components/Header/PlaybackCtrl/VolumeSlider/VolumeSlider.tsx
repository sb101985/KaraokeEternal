import React from 'react'
import Slider from 'components/Slider/Slider'
import NavIcon from 'components/NavIcon/NavIcon'
import useOptimisticValue from 'lib/useOptimisticValue'
import styles from './VolumeSlider.css'

interface VolumeSliderProps {
  volume: number
  onVolumeChange: (value: number) => void
}

// Baylor Lab: line icon, thin track, percentage
const VolumeSlider = ({ volume, onVolumeChange }: VolumeSliderProps) => {
  // optimistic value, since the player-reported volume is throttled
  const [displayVolume, setDisplayVolume] = useOptimisticValue(volume)

  const handleChange = (val: number) => {
    setDisplayVolume(val)
    onVolumeChange(val)
  }

  const icon = displayVolume === 0 ? 'volumeOff' : displayVolume < 0.5 ? 'volumeLow' : 'volume'

  return (
    <div className={styles.container}>
      <span className={styles.icon}><NavIcon name={icon} size={20} /></span>
      <Slider
        aria-label='Volume'
        className={styles.slider}
        min={0}
        max={1}
        onChange={handleChange}
        step={0.01}
        value={displayVolume}
      />
      <span className={`${styles.pct} volume-pct`}>{Math.round(displayVolume * 100)}</span>
    </div>
  )
}

export default VolumeSlider
