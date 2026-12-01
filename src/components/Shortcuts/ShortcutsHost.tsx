// Baylor Lab: keyboard shortcuts help (press ?)
import React, { useEffect, useState } from 'react'
import Modal from 'components/Modal/Modal'
import { useAppSelector } from 'store/hooks'
import { SHORTCUTS_EVENT } from 'routes/Library/components/DesktopLibrary/openShortcuts'
import styles from './ShortcutsHost.css'

const ShortcutsHost = () => {
  const [open, setOpen] = useState(false)
  const isAdmin = useAppSelector(state => state.user.isAdmin)

  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(SHORTCUTS_EVENT, onOpen)
    return () => window.removeEventListener(SHORTCUTS_EVENT, onOpen)
  }, [])

  if (!open) return null

  const rows: [string, string][] = [
    ['/  or  Ctrl K', 'Search songs and artists'],
    ['↑  ↓', 'Move through the song list'],
    ['Page Up / Down', 'Jump 10 songs'],
    ['Enter  or  double-click', isAdmin ? 'Add to the queue (choose who’s singing)' : 'Add to the queue'],
    ['Right-click  or  Shift F10', 'More options for a song'],
    ['S', 'Star or unstar the song'],
    ...(isAdmin ? [['I', 'Song info'] as [string, string]] : []),
    ['Space', 'Play / pause (admins, or when it’s your song)'],
    ['Esc', 'Clear the search'],
    ['?', 'Show these shortcuts'],
  ]

  return (
    <Modal title='Keyboard shortcuts' onClose={() => setOpen(false)} className={styles.modal}>
      <dl className={styles.list}>
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k.split('  ').map(part => (part === 'or' ? <span key={part}>or</span> : <kbd key={part}>{part}</kbd>))}</dt>
            <dd>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
    </Modal>
  )
}

export default ShortcutsHost
