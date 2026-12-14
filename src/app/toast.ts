import { create } from 'zustand'

export interface ToastItem {
  id: number
  text: string
}
export const useToast = create<{ items: ToastItem[] }>(() => ({ items: [] }))
let seq = 0
export function toast(text: string | string[]): void {
  for (const t of Array.isArray(text) ? text : [text]) if (t) toastFor(t)
}
export function toastFor(t: string, ms = 2600): number {
  seq += 1
  const id = seq
  useToast.setState((s) => ({ items: [...s.items.filter((x) => x.text !== t), { id, text: t }].slice(-3) }))
  setTimeout(() => useToast.setState((s) => ({ items: s.items.filter((x) => x.id !== id) })), ms)
  return id
}
export function notify(text: string): void {
  toast(text)
}
