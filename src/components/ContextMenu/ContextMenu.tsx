// Baylor Lab: right-click menu (desktop)
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import styles from './ContextMenu.css'
import { currentScale } from 'lib/screenScale'

export interface MenuItem {
  label: string
  hint?: string // keyboard shortcut shown on the right
  onSelect?: () => void
  disabled?: boolean
  separator?: boolean
  danger?: boolean
}

interface Props {
  x: number
  y: number
  title?: string
  items: MenuItem[]
  onClose: () => void
}

const ContextMenu = ({ x, y, title, items, onClose }: Props) => {
  const ref = useRef<HTMLDivElement>(null)
  // x/y are window coordinates; on scaled-up wide screens the page's own pixels are bigger
  const [pos, setPos] = useState(() => ({ left: x / currentScale(), top: y / currentScale() }))
  const [active, setActive] = useState(-1)
  const choices = items.map((it, i) => (it.separator || it.disabled ? -1 : i)).filter(i => i >= 0)

  // keep it on screen
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const z = currentScale()
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) / z,
      top: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) / z,
    })
  }, [x, y])

  useEffect(() => {
    ref.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onBlur = () => onClose()
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('resize', onBlur)
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('resize', onBlur)
    }
  }, [onClose])

  const choose = (i: number) => {
    const it = items[i]
    if (!it || it.disabled || it.separator) return
    onClose()
    it.onSelect?.()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const at = choices.indexOf(active)
      const next = e.key === 'ArrowDown' ? (at + 1) % choices.length : (at <= 0 ? choices.length - 1 : at - 1)
      setActive(choices[next])
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      choose(active)
    }
  }

  return createPortal(
    <div
      ref={ref}
      className={styles.menu}
      style={pos}
      role='menu'
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onContextMenu={e => e.preventDefault()}
    >
      {title && <div className={styles.title}>{title}</div>}
      {items.map((it, i) => it.separator
        ? <div key={`sep-${items[i - 1]?.label ?? i}`} className={styles.sep} role='separator' />
        : (
            <button
              key={it.label}
              type='button'
              role='menuitem'
              className={clsx(styles.item, i === active && styles.active, it.danger && styles.danger)}
              disabled={it.disabled}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span>{it.label}</span>
              {it.hint && <kbd>{it.hint}</kbd>}
            </button>
          ))}
    </div>,
    document.body,
  )
}

export default ContextMenu
