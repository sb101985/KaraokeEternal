// Baylor Lab: keep the library on the device (IndexedDB), so opening the app shows it at once and
// only a changed library is downloaded again — the server skips the push when versions match.
import type { PackedLibrary } from 'shared/libraryWire'

const DB = 'bl-karaoke'
const STORE = 'kv'
const KEY = 'library'

let dbPromise: Promise<IDBDatabase> | null = null

const openDb = () => {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

/** The saved library, or null (none saved, storage unavailable, or too slow to matter) */
export async function loadLibrary (timeoutMs = 2500): Promise<PackedLibrary | null> {
  if (typeof indexedDB === 'undefined') return null
  const read = openDb().then(db => new Promise<PackedLibrary | null>((resolve) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
    req.onsuccess = () => resolve((req.result as PackedLibrary) ?? null)
    req.onerror = () => resolve(null)
  }))
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), timeoutMs))
  try {
    return await Promise.race([read, timeout])
  } catch {
    return null
  }
}

export async function saveLibrary (lib: PackedLibrary): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    db.transaction(STORE, 'readwrite').objectStore(STORE).put(lib, KEY)
  } catch {
    // not kept; it's downloaded next time instead
  }
}
