import React, { useState } from 'react'
import clsx from 'clsx'
import Icon from 'components/Icon/Icon'
import styles from './UserImage.css'

interface UserImageProps {
  className?: string
  name?: string // Baylor Lab: initials instead of the silhouette when there's no picture
  dateUpdated: number
  userId: number
}

const initials = (name: string) => {
  const w = name.match(/[\p{L}\p{N}]+/gu) ?? ['?']
  return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : w[0].slice(0, 2)).toUpperCase()
}

const UserImageContent = ({ dateUpdated, userId, name }: { dateUpdated: number, userId: number, name?: string }) => {
  const [loading, setLoading] = useState(true)
  const [errored, setErrored] = useState(false)

  const handleLoaded = () => setLoading(false)

  const handleError = () => {
    setLoading(false)
    setErrored(true)
  }

  return (
    <>
      {(loading || errored) && (name
        ? <span className={styles.initials}>{initials(name)}</span>
        : <Icon icon='ACCOUNT' />
      )}

      {!errored && (
        <img
          src={`${document.baseURI}api/user/${userId}/image?v=${dateUpdated}`}
          onLoad={handleLoaded}
          onError={handleError}
          style={{
            display: loading ? 'none' : 'initial',
          }}
        />
      )}
    </>
  )
}

const UserImage = ({ className, dateUpdated, userId, name }: UserImageProps) => (
  <div className={clsx(styles.container, className)}>
    <UserImageContent
      key={`${userId}-${dateUpdated}`}
      userId={userId}
      dateUpdated={dateUpdated}
      name={name}
    />
  </div>
)

export default UserImage
