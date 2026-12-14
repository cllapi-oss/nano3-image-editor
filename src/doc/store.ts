// Image list kept in the browser (IndexedDB). No undo stack, no canvas.
import { create } from 'zustand'
import type { BoardNode, GenSnapshot, PendingCard } from './types'
import { getJson, putJson } from '../shell/db'

export interface DocState {
  nodes: BoardNode[]
  pending: PendingCard[]
  selected: string[]
  lastEdited: string | null
  ready: boolean
  /** the most recent failed job (used to offer a retry on the other line) */
  lastFail: { snap: GenSnapshot; title: string; t: number } | null
}
export const useBoard = create<DocState>(() => ({ nodes: [], pending: [], selected: [], lastEdited: null, ready: false, lastFail: null }))

const DOC_KEY = 'doc-v1'
let saveTimer: ReturnType<typeof setTimeout> | null = null
function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void putJson(DOC_KEY, { nodes: useBoard.getState().nodes })
  }, 300)
}
export async function loadDoc(): Promise<void> {
  const j = (await getJson(DOC_KEY).catch(() => null)) as { nodes?: BoardNode[] } | null
  useBoard.setState({ nodes: Array.isArray(j?.nodes) ? j!.nodes : [], ready: true })
  useBoard.subscribe((s, p) => {
    if (s.nodes !== p.nodes) scheduleSave()
  })
}
export function mutate(fn: (s: DocState) => Partial<DocState>, _undo = true): void {
  void _undo
  useBoard.setState((s) => fn(s))
}
export function addNodesUndoable(nodes: BoardNode[], _sel = true): void {
  void _sel
  useBoard.setState((s) => ({ nodes: [...s.nodes, ...nodes] }))
}
export function select(ids: string[]): void {
  useBoard.setState({ selected: ids })
}
export function dropPending(id: string): void {
  useBoard.setState((s) => ({ pending: s.pending.filter((p) => p.id !== id) }))
}
export function removeNodes(ids: string[]): void {
  useBoard.setState((s) => ({ nodes: s.nodes.filter((n) => !ids.includes(n.id)) }))
}
