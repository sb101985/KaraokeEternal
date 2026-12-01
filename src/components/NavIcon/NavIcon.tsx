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
