import React, { useState, useRef } from 'react'
import clsx from 'clsx'
import { useAppDispatch, useAppSelector } from 'store/hooks'
import { setFilterStr, resetFilterStr, toggleFilterStarred } from '../../modules/library'
import Button from 'components/Button/Button'
import { SCOPES, scopePlaceholder, setSearchScope, useSearchScope } from '../../searchScope'
import styles from './LibraryHeader.css'

const LibraryHeader = () => {
  const dispatch = useAppDispatch()
  const { filterStr, filterStarred } = useAppSelector(state => state.library)

  const searchInputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(filterStr)
  const scope = useSearchScope()
  const [focused, setFocused] = useState(false)

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setValue(event.target.value)
    dispatch(setFilterStr(event.target.value))
  }

  const clearSearch = () => {
    setValue('')
    dispatch(resetFilterStr())
  }

  const handleMagnifierClick = () => {
    if (value.trim()) clearSearch()
    else searchInputRef.current?.focus()
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.bar}>
        <div className={styles.container}>
          <Button
            className={clsx(styles.btnMagnifier, filterStr && styles.active)}
            icon='MAGNIFIER'
            onClick={handleMagnifierClick}
            aria-label={value.trim() ? 'Clear Search' : 'Search'}
          />
          <input
            type='search'
            className={styles.searchInput}
            placeholder={scopePlaceholder(scope)}
            value={value}
            onChange={handleChange}
            ref={searchInputRef}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
          {filterStr && (
            <Button
              icon='CLEAR'
              onClick={clearSearch}
              className={clsx(styles.btnClear, styles.active)}
              aria-label='Clear Search'
            />
          )}
          <Button
            className={clsx(styles.btnStar, filterStarred && styles.active)}
            icon='STAR_FULL'
            onClick={() => dispatch(toggleFilterStarred())}
            aria-label='Starred Only'
            aria-pressed={filterStarred}
          />
        </div>
      </div>
      {(focused || value.trim() !== '') && (
        <div className={styles.scope} role='radiogroup' aria-label='Search in'>
          {SCOPES.map(([v, , short]) => (
            <button
              key={v}
              type='button'
              role='radio'
              aria-checked={scope === v}
              className={clsx(scope === v && styles.scopeOn)}
              // keep the keyboard up if the search box has focus
              onPointerDown={e => e.preventDefault()}
              onClick={() => setSearchScope(v)}
            >
              {short}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default LibraryHeader
