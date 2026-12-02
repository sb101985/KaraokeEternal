import React from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import store from './store/store'
import socket from 'lib/socket'
import AppRouter from 'lib/AppRouter'
import { connectSocket } from './store/modules/user'
import Persistor from 'store/Persistor'
import { loadLibrary } from 'lib/libraryCache'
import { unpackLibrary } from 'shared/libraryWire'
import { LIBRARY_PUSH } from 'shared/actionTypes'

Persistor.init(store, async () => {
  // Baylor Lab: show the library kept on this device right away; connecting afterwards
  // tells the server which version we have, so it's only sent again if it changed
  const lib = await loadLibrary()
  if (lib && store.getState().library.version === 0) {
    store.dispatch({ type: LIBRARY_PUSH, payload: unpackLibrary(lib) })
  }

  // rehydration complete; open socket connection
  // if it looks like we have a valid session
  if (store.getState().user.userId !== null) {
    store.dispatch(connectSocket())
    socket.open()
  }
})

socket.on('reconnect_attempt', () => {
  store.dispatch(connectSocket())
})

// ========================================================
// Go!
// ========================================================
createRoot(document.getElementById('root'))
  .render(
    <React.StrictMode>
      <RouterProvider router={AppRouter} />
    </React.StrictMode>,
  )

// Baylor Lab: register the service worker so browsers offer to install the app
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href, { scope: new URL(document.baseURI).pathname })
      .catch(() => { /* not installable here; the site works the same */ })
  })
}
