// Baylor Lab: send the library in the compact row format to apps that understand it (they say so
// when connecting), and the original format to any still running an older copy of the app
import type { Server, Socket } from 'socket.io'
import Library from '../Library/Library.js'
import { LIBRARY_PUSH } from '../../shared/actionTypes.js'

export const libraryPayloadFor = (sock: Socket) =>
  sock.handshake.query.wire === '2' ? Library.getPacked() : Library.get()

export default function emitLibrary (io: Server): void {
  for (const sock of io.sockets.sockets.values()) {
    sock.emit('action', { type: LIBRARY_PUSH, payload: libraryPayloadFor(sock) })
  }
}
