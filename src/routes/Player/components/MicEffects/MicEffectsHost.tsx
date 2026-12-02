// Baylor Lab: runs the live mic effects on the player computer when they're turned on
import { useEffect } from 'react'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { micEngine, listMicDevices } from 'lib/micEffects'
import { playerStatus, saveMic } from '../../modules/player'

const MicEffectsHost = () => {
  const dispatch = useAppDispatch()
  const mic = useAppSelector(state => state.player.mic)

  // apply settings (and keep them on this computer)
  useEffect(() => {
    saveMic(mic)
    let cancelled = false
    const run = async () => {
      const micStatus = await micEngine.apply(mic)
      if (cancelled) return
      // device names only show once the mic has been allowed
      const micDevices = mic.isEnabled ? await listMicDevices() : undefined
      dispatch(playerStatus(micDevices ? { micStatus, micDevices } : { micStatus }, true))
    }
    run()
    return () => {
      cancelled = true
    }
  }, [dispatch, mic])

  // the list of mics, kept current as they're plugged in and out
  useEffect(() => {
    const refresh = () => listMicDevices().then(micDevices => dispatch(playerStatus({ micDevices })))
    refresh()
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh)
  }, [dispatch])

  // browsers hold audio until someone clicks in the window
  useEffect(() => {
    const onPointer = async () => {
      const micStatus = await micEngine.resume()
      if (micStatus !== null) dispatch(playerStatus({ micStatus }, true))
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onPointer)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onPointer)
    }
  }, [dispatch])

  // player closed
  useEffect(() => () => micEngine.stop(), [])

  return null
}

export default MicEffectsHost
