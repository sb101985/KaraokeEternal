import React, { useState } from 'react'
import Panel from 'components/Panel/Panel'
import Logo from 'components/Logo/Logo'
import Modal from 'components/Modal/Modal'
import Button from 'components/Button/Button'
// @ts-expect-error: not worth configuring TS for this one weird import
import html from '<PROJECT_ROOT>/CHANGELOG.md'
import styles from './About.css'

const curYear = new Date().getFullYear()

const About = () => {
  const [changelogOpen, setChangelogOpen] = useState(false)
  const toggleChangelog = () => setChangelogOpen(prevState => !prevState)

  return (
    <Panel title='About' contentClassName={styles.content}>
      <>
        {/* @ts-expect-error: global via Webpack */}
        <a href={__KE_URL_HOME__} target='_blank' rel='noreferrer'>
          <Logo className={styles.logo} />
        </a>
        <p className={styles.sm}>
          v
          {/* @ts-expect-error: global via Webpack */}
          {__KE_VERSION__}
          {' · '}
          {/* @ts-expect-error: global via Webpack */}
          <a href={__KE_URL_REPO__} target='_blank' rel='noreferrer'>Source</a>
          {' · '}
          <a className={styles.pseudolink} onClick={toggleChangelog}>Changelog</a>
          {' · '}
          <a href='/licenses.txt' target='_blank'>Licenses</a>
        </p>
        {/* the ISC license asks that the original copyright notice stay with copies */}
        <p className={styles.sm}>
          Built on Karaoke Eternal &copy;
          {`2019-${curYear}`}
          {' '}
          <a href='https://www.radroot.com' target='_blank' rel='noreferrer'>RadRoot LLC</a>
          {' '}
          (ISC License)
        </p>

        {changelogOpen && (
          <Modal
            title='Changelog'
            className={styles.changelog}
            onClose={toggleChangelog}
            scrollable
            buttons={(
              <Button variant='primary' onClick={toggleChangelog}>
                Done
              </Button>
            )}
          >
            {/* @todo: without this anchor the changelog gets scrolled to
              the first "real" link, even with focusTrapped=false */}
            <a href='' aria-hidden></a>
            {/* eslint-disable-next-line @eslint-react/dom-no-dangerously-set-innerhtml -- CHANGELOG.md compiled at build time */}
            <div dangerouslySetInnerHTML={{ __html: html }} />
          </Modal>
        )}
      </>
    </Panel>
  )
}

export default About
