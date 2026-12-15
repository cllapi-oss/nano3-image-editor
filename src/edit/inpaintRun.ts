import { host } from '../host'
import { fitPatch, type InpaintSnap } from './inpaint'

async function decode(b: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === 'function') return await createImageBitmap(b)
  const url = URL.createObjectURL(b)
  try {
    const im = new Image()
    im.src = url
    await im.decode()
    return Object.assign(im, { width: im.naturalWidth, height: im.naturalHeight })
  } finally {
    URL.revokeObjectURL(url)
  }
}
function canvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | null
  if (!g) throw new Error('canvas')
  return { c, g }
}

export type PasteResult = { ok: true; blob: Blob } | { ok: false; why: string }
export async function pasteBack(ip: InpaintSnap, result: Blob): Promise<PasteResult> {
  const bits: { close?: () => void }[] = []
  const cvs: HTMLCanvasElement[] = []
  try {
    const base = await host.loadImage(ip.base)
    if (!base) return { ok: false, why: 'base' }
    const [bi, ri] = await Promise.all([decode(base), decode(result)])
    bits.push(bi as { close?: () => void }, ri as { close?: () => void })
    if (bi.width !== ip.W || bi.height !== ip.H) return { ok: false, why: 'size' }
    const { x, y, w, h } = ip.rect
    const A = canvas(ip.W, ip.H)
    cvs.push(A.c)
    A.g.drawImage(bi, 0, 0)
    const O = A.g.getImageData(x, y, w, h)
    const B = canvas(w, h)
    cvs.push(B.c)
    B.g.imageSmoothingEnabled = true
    B.g.imageSmoothingQuality = 'high'
    B.g.drawImage(ri, 0, 0, w, h)
    const N = B.g.getImageData(0, 0, w, h)
    const r = fitPatch(O, N, ip.boxes, ip.feather)
    if (!r.ok || !r.data) return { ok: false, why: r.why || 'fit' }
    const out = A.g.createImageData(w, h)
    out.data.set(r.data)
    A.g.putImageData(out, x, y)
    const blob = await new Promise<Blob | null>((res) => A.c.toBlob(res, 'image/png'))
    return blob ? { ok: true, blob } : { ok: false, why: 'encode' }
  } catch {
    return { ok: false, why: 'error' }
  } finally {
    for (const b of bits) b.close?.()
    for (const c of cvs) c.width = c.height = 0
  }
}

export async function resultBlob(blob: Blob | null, preAsset?: string, url?: string): Promise<Blob | null> {
  if (blob) return blob
  if (preAsset) return await host.loadImage(preAsset).catch(() => null)
  if (url) {
    try {
      const r = await fetch(url)
      return r.ok ? await r.blob() : null
    } catch {
      return null
    }
  }
  return null
}
