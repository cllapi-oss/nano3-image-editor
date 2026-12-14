import { useEffect, useState } from 'react'
import { host } from '../host'
import type { BoardNode } from './types'

const urls = new Map<string, string>()
async function urlOf(asset: string): Promise<string> {
  const hit = urls.get(asset)
  if (hit) return hit
  const b = await host.loadImage(asset)
  const u = URL.createObjectURL(b)
  urls.set(asset, u)
  return u
}
export function useNodeSrc(node: Pick<BoardNode, 'asset' | 'url' | 'kind'>, _full: boolean): { src: string; expired: boolean; missing: boolean; retry: () => void; onError: () => void } {
  void _full
  const [src, setSrc] = useState(() => (node.asset ? urls.get(node.asset) || '' : ''))
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let live = true
    if (!node.asset) {
      setSrc('')
      return
    }
    urlOf(node.asset)
      .then((u) => live && (setSrc(u), setMissing(false)))
      .catch(() => live && setMissing(true))
    return () => {
      live = false
    }
  }, [node.asset])
  return { src, expired: false, missing, retry: () => {}, onError: () => setMissing(true) }
}
function extOf(mime: string): string {
  return /png/.test(mime) ? 'png' : /webp/.test(mime) ? 'webp' : /gif/.test(mime) ? 'gif' : 'jpg'
}
export async function downloadNodes(nodes: (BoardNode | undefined)[]): Promise<void> {
  let i = 0
  for (const n of nodes) {
    if (!n?.asset) continue
    const b = await host.loadImage(n.asset).catch(() => null)
    if (!b) continue
    const a = document.createElement('a')
    a.href = URL.createObjectURL(b)
    i += 1
    a.download = `nano3-${new Date(n.createdAt || Date.now()).toISOString().slice(0, 19).replace(/[-:T]/g, '')}${i > 1 ? '-' + i : ''}.${extOf(b.type || n.mime)}`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
}
export async function cropAsset(asset: string, r: { x: number; y: number; w: number; h: number }): Promise<Blob | null> {
  const b = await host.loadImage(asset)
  const bmp = await createImageBitmap(b)
  const w = Math.max(1, Math.round(r.w))
  const h = Math.max(1, Math.round(r.h))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(bmp, Math.round(r.x), Math.round(r.y), w, h, 0, 0, w, h)
  bmp.close()
  return await new Promise((res) => c.toBlob((x) => res(x), 'image/png'))
}
