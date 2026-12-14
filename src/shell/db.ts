// Tiny IndexedDB wrapper: images (Blob) and the image list (JSON). Nothing leaves the browser.
const DB = 'nano3-editor'
let dbp: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => {
        r.result.createObjectStore('blobs')
        r.result.createObjectStore('json')
      }
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
  return dbp
}
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode)
    const q = fn(t.objectStore(store))
    q.onsuccess = () => res(q.result)
    q.onerror = () => rej(q.error)
  })
}
export const putBlob = (id: string, b: Blob) => tx('blobs', 'readwrite', (s) => s.put(b, id)).then(() => undefined)
export const getBlob = (id: string) => tx<Blob | undefined>('blobs', 'readonly', (s) => s.get(id))
export const delBlob = (id: string) => tx('blobs', 'readwrite', (s) => s.delete(id)).then(() => undefined)
export const putJson = (k: string, v: unknown) => tx('json', 'readwrite', (s) => s.put(v, k)).then(() => undefined)
export const getJson = (k: string) => tx<unknown>('json', 'readonly', (s) => s.get(k))
