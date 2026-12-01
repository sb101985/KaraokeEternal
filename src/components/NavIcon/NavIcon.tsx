// Baylor Lab: line icons for the menus (24px grid, stroke-based)
import React from 'react'

const PATHS: Record<string, React.ReactNode> = {
  library: (
    <>
      <path d='M9 18V5l12-2v13' />
      <circle cx='6' cy='18' r='3' />
      <circle cx='18' cy='16' r='3' />
    </>
  ),
  queue: (
    <>
      <path d='M3 6h12M3 12h12M3 18h8' />
      <path d='M17 14v7l5-3.5z' fill='currentColor' />
    </>
  ),
  account: (
    <>
      <circle cx='12' cy='8' r='4' />
      <path d='M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6' />
    </>
  ),
  settings: (
    <>
      <circle cx='12' cy='12' r='3' />
      <path d='M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.54V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.54 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.54-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.54-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h0a1.7 1.7 0 0 0 1-1.54V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.54 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v0a1.7 1.7 0 0 0 1.54 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.54 1z' />
    </>
  ),
  rooms: (
    <>
      <path d='M3 21h18M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17' />
      <circle cx='15' cy='12' r='1' fill='currentColor' />
    </>
  ),
  users: (
    <>
      <circle cx='9' cy='8' r='3.5' />
      <path d='M2.5 20c1-3.4 3.4-5.2 6.5-5.2s5.5 1.8 6.5 5.2' />
      <path d='M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.9c1.8.6 3 2.3 3.6 5.1' />
    </>
  ),
  sliders: (
    <>
      <path d='M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0' />
      <circle cx='16' cy='6' r='2' />
      <circle cx='10' cy='12' r='2' />
      <circle cx='18' cy='18' r='2' />
    </>
  ),
  mic: (
    <>
      <rect x='9' y='2' width='6' height='12' rx='3' />
      <path d='M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8' />
    </>
  ),
  info: (
    <>
      <circle cx='12' cy='12' r='10' />
      <path d='M12 16v-5M12 8h.01' />
    </>
  ),
  play: <path d='M7 4.5v15l12.5-7.5z' fill='currentColor' />,
  pause: (
    <>
      <rect x='6' y='4.5' width='4' height='15' rx='1' fill='currentColor' stroke='none' />
      <rect x='14' y='4.5' width='4' height='15' rx='1' fill='currentColor' stroke='none' />
    </>
  ),
  next: (
    <>
      <path d='M5 5v14l10-7z' fill='currentColor' />
      <path d='M19 5v14' />
    </>
  ),
  volume: (
    <>
      <path d='M11 5 6 9H3v6h3l5 4z' fill='currentColor' />
      <path d='M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' />
    </>
  ),
  volumeLow: (
    <>
      <path d='M11 5 6 9H3v6h3l5 4z' fill='currentColor' />
      <path d='M15.5 8.5a5 5 0 0 1 0 7' />
    </>
  ),
  volumeOff: (
    <>
      <path d='M11 5 6 9H3v6h3l5 4z' fill='currentColor' />
      <path d='m16 9 5 6M21 9l-5 6' />
    </>
  ),
  fullscreen: <path d='M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5' />,
  plus: <path d='M12 5v14M5 12h14' />,
  star: <path d='m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z' />,
  search: (
    <>
      <circle cx='11' cy='11' r='7' />
      <path d='m20 20-3.5-3.5' />
    </>
  ),
  keyboard: (
    <>
      <rect x='2' y='6' width='20' height='12' rx='2' />
      <path d='M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10' />
    </>
  ),
  player: (
    <>
      <rect x='2' y='4' width='20' height='13' rx='2' />
      <path d='M8 21h8M12 17v4' />
      <path d='M10 8v5l4-2.5z' fill='currentColor' />
    </>
  ),
}

const NavIcon = ({ name, size = 22 }: { name: keyof typeof PATHS | string, size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox='0 0 24 24'
    fill='none'
    stroke='currentColor'
    strokeWidth='2'
    strokeLinecap='round'
    strokeLinejoin='round'
    aria-hidden='true'
  >
    {PATHS[name]}
  </svg>
)

export default NavIcon
