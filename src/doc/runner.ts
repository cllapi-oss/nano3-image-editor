// Runs one image job against the API and lands the result as a new image.
import { host } from '../host'
import { newId } from '../host/runtime'
import { imageTotal, type ImageModel } from '../lib/rules'
import type { BoardNode, GenSnapshot } from './types'
import { useBoard } from './store'
import * as core from './core'
import { generate } from '../shell/api'

const running = new Map<string, AbortController>()

export async function submitImages(o: { snap: GenSnapshot; count: number; model: ImageModel; sources: string[]; anchor?: string }): Promise<string[]> {
  const pid = newId('p')
  const price = imageTotal(o.model, { model: o.model.name, size: o.snap.size || '1K', ratio: o.snap.ratio, count: 1 }, o.snap.refAssets.length)
  useBoard.setState((s) => ({ pending: [...s.pending, { id: pid, kind: 'image', status: 'running', t0: Date.now(), snap: o.snap, sources: o.sources, price }] }))
  const ac = new AbortController()
  running.set(pid, ac)
  void (async () => {
    const r = await generate(o.snap, ac.signal)
    running.delete(pid)
    if (!useBoard.getState().pending.some((p) => p.id === pid)) return
    if (!r.ok) {
      useBoard.setState((s) => ({ pending: s.pending.map((p) => (p.id === pid ? { ...p, status: 'failed', error: r.error } : p)), lastFail: { snap: o.snap, title: r.error[0], t: Date.now() } }))
      return
    }
    try {
      const a = await host.saveImage(r.blob)
      const s = useBoard.getState()
      const from = s.nodes.find((n) => n.id === o.anchor)
      const node: BoardNode = {
        id: core.makeNodeId(),
        kind: 'image',
        asset: a.id,
        mime: a.mime,
        natW: a.width,
        natH: a.height,
        x: (from?.x || 0) + 40,
        y: from?.y || 0,
        width: 320,
        height: Math.round((320 * a.height) / Math.max(1, a.width)),
        zIndex: core.maxZ(s.nodes) + 1,
        origin: 'gen',
        createdAt: Date.now(),
        pid,
        snap: o.snap,
        price,
        sources: o.sources,
      }
      useBoard.setState((st) => ({ nodes: [...st.nodes, node], pending: st.pending.filter((p) => p.id !== pid), lastFail: null }))
    } catch {
      useBoard.setState((st) => ({ pending: st.pending.map((p) => (p.id === pid ? { ...p, status: 'failed', error: ['图片没存下来', '浏览器存储空间可能满了'] } : p)) }))
    }
  })()
  return [pid]
}
export async function confirmCancel(pid: string): Promise<boolean> {
  if (!window.confirm('确定取消吗？请求已经发出，这一次可能仍会扣费。')) return false
  running.get(pid)?.abort()
  running.delete(pid)
  useBoard.setState((s) => ({ pending: s.pending.filter((p) => p.id !== pid) }))
  return true
}
export const areaSize = { w: 0, h: 0 }
export function panToBox(_n: unknown, _w: number, _h: number): void {
  void _n
  void _w
  void _h
}
