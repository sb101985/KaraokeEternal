import React from 'react'
import clsx from 'clsx'
import styles from './Panel.css'

interface PanelProps {
  children: React.ReactElement
  className?: string
  contentClassName?: string
  title: string
  titleComponent?: React.ReactElement
  description?: React.ReactNode // Baylor Lab: one line under the title
}

const Panel = ({ children, className, contentClassName, title, titleComponent, description }: PanelProps) => (
  <div className={clsx(styles.container, className)}>
    <div className={styles.titleContainer}>
      <div>
        <h1>{title}</h1>
        {description && <p className={styles.description}>{description}</p>}
      </div>
      {titleComponent}
    </div>
    <div className={clsx(styles.content, contentClassName)}>
      {children}
    </div>
  </div>
)

export default Panel
