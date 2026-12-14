import { create } from 'zustand'

const K = 'nano3-editor-key'
function read(): string {
  try {
    return localStorage.getItem(K) || ''
  } catch {
    return ''
  }
}
export const useKey = create<{ key: string; remember: boolean }>(() => {
  const k = read()
  return { key: k, remember: !!k }
})
export function setKey(key: string, remember: boolean): void {
  const k = key.trim()
  useKey.setState({ key: k, remember })
  try {
    if (remember && k) localStorage.setItem(K, k)
    else localStorage.removeItem(K)
  } catch {
    /* private mode */
  }
}
export function clearKey(): void {
  setKey('', false)
}
