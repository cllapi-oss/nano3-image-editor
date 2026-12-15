import type { Box } from './logic'

export const INPAINT_TEXT = {
  zh: { name: '局部重绘', tip: '开启后只重画框里的部分，框外的地方一个像素都不变。', fallback: '这次接不上，已改用整张重绘' },
  en: { name: 'Inpaint', tip: 'Only the boxed area is redrawn; everything outside stays pixel-identical.', fallback: "The patch didn't blend in, so the whole image was redrawn instead" },
}

export const INPAINT_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9', '2:3', '3:2']
export const PAD_K = 0.15
export const PAD_MIN = 24
export const MIN_SIDE = 256
export const MAX_AREA = 0.85
export const SEAM_MAX = 12

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface InpaintSnap {
  base: string
  W: number
  H: number
  rect: Rect
  boxes: Rect[]
  feather: number
  full: { prompt: string; ratio: string; size?: string; refAssets: string[]; refNodes: (string | null)[] }
}

const rnum = (r: string) => {
  const [a, b] = r.split(':').map(Number)
  return a / b
}

export function planCrop(boxes: Box[], W: number, H: number, ratios: string[] = INPAINT_RATIOS): { rect: Rect; ratio: string; pad: number } | null {
  if (!boxes.length || !(W > 0) || !(H > 0)) return null
  const ux0 = Math.min(...boxes.map((b) => b.x)) * W
  const uy0 = Math.min(...boxes.map((b) => b.y)) * H
  const ux1 = Math.max(...boxes.map((b) => b.x + b.w)) * W
  const uy1 = Math.max(...boxes.map((b) => b.y + b.h)) * H
  const pad = Math.max(PAD_MIN, PAD_K * Math.max(ux1 - ux0, uy1 - uy0))
  const cx0 = Math.max(0, ux0 - pad)
  const cy0 = Math.max(0, uy0 - pad)
  const cx1 = Math.min(W, ux1 + pad)
  const cy1 = Math.min(H, uy1 + pad)
  const cw = cx1 - cx0
  const ch = cy1 - cy0
  if (!(cw > 0) || !(ch > 0)) return null
  const cur = Math.log(cw / ch)
  const list = ratios.filter((r) => INPAINT_RATIOS.includes(r)).sort((a, b) => Math.abs(Math.log(rnum(a)) - cur) - Math.abs(Math.log(rnum(b)) - cur))
  for (const ratio of list) {
    const r = rnum(ratio)
    let w = Math.max(cw, ch * r)
    let h = w / r
    if (w > W + 0.5 || h > H + 0.5) continue
    const k = Math.max(1, Math.min(MIN_SIDE / Math.min(w, h), W / w, H / h))
    w = Math.min(W, Math.round(w * k))
    h = Math.min(H, Math.round(h * k))
    if (w * h > MAX_AREA * W * H) return null
    const x = Math.round(Math.max(0, Math.min(W - w, (cx0 + cx1) / 2 - w / 2)))
    const y = Math.round(Math.max(0, Math.min(H - h, (cy0 + cy1) / 2 - h / 2)))
    return { rect: { x, y, w, h }, ratio, pad }
  }
  return null
}
export function featherOf(pad: number): number {
  return Math.max(6, Math.round(pad * 0.5))
}
export function toCropBox(b: Box, rect: Rect, W: number, H: number): Box {
  return { x: (b.x * W - rect.x) / rect.w, y: (b.y * H - rect.y) / rect.h, w: (b.w * W) / rect.w, h: (b.h * H) / rect.h }
}
export function toCropPx(b: Box, rect: Rect, W: number, H: number): Rect {
  return { x: b.x * W - rect.x, y: b.y * H - rect.y, w: b.w * W, h: b.h * H }
}
export const INPAINT_HEAD =
  '图 1 是从一张大图里裁出来的局部，改完要原样贴回大图：构图、视角、画面边缘和宽高比例都保持不变，不要移动、缩放或重新构图，也不要改整体色调和亮度；只改下面标注框里的内容，框外的部分要和图 1 一模一样。'

export interface Img {
  data: Uint8ClampedArray
  width: number
  height: number
}
export function distMap(w: number, h: number, boxes: Rect[]): Float32Array {
  const d = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const py = y + 0.5
    for (let x = 0; x < w; x++) {
      const px = x + 0.5
      let best = Infinity
      for (const b of boxes) {
        const dx = Math.max(b.x - px, 0, px - (b.x + b.w))
        const dy = Math.max(b.y - py, 0, py - (b.y + b.h))
        const v = dx === 0 && dy === 0 ? 0 : Math.sqrt(dx * dx + dy * dy)
        if (v < best) best = v
      }
      d[y * w + x] = best
    }
  }
  return d
}
export function featherMask(dist: Float32Array, feather: number): Float32Array {
  const m = new Float32Array(dist.length)
  for (let i = 0; i < dist.length; i++) {
    const t = 1 - dist[i] / feather
    m[i] = t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t)
  }
  return m
}
function grayOf(im: Img): Float32Array {
  const g = new Float32Array(im.width * im.height)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * im.data[j] + 0.587 * im.data[j + 1] + 0.114 * im.data[j + 2]
  return g
}
function shrink(src: ArrayLike<number>, w: number, h: number, k: number, ch = 1): { v: Float32Array; w: number; h: number } {
  const w2 = Math.max(1, Math.floor(w / k))
  const h2 = Math.max(1, Math.floor(h / k))
  const v = new Float32Array(w2 * h2 * ch)
  const n = k * k
  for (let y = 0; y < h2; y++)
    for (let x = 0; x < w2; x++)
      for (let c = 0; c < ch; c++) {
        let s = 0
        for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) s += src[((y * k + yy) * w + x * k + xx) * ch + c]
        v[(y * w2 + x) * ch + c] = s / n
      }
  return { v, w: w2, h: h2 }
}
function shiftScore(a: Float32Array, b: Float32Array, ring: Uint8Array, w: number, h: number, sx: number, sy: number, step: number, ma: number, mb: number): number {
  let s = 0
  let n = 0
  for (let y = 0; y < h; y += step) {
    const yy = y + sy
    if (yy < 0 || yy >= h) continue
    for (let x = 0; x < w; x += step) {
      const i = y * w + x
      if (!ring[i]) continue
      const xx = x + sx
      if (xx < 0 || xx >= w) continue
      s += Math.abs(a[i] - ma - (b[yy * w + xx] - mb))
      n++
    }
  }
  return n ? s / n : Infinity
}
function ringMean(g: Float32Array, ring: Uint8Array): number {
  let s = 0
  let n = 0
  for (let i = 0; i < g.length; i++) if (ring[i]) (s += g[i]), n++
  return n ? s / n : 0
}
export function findShift(O: Img, N: Img, ring: Uint8Array, range: number): { dx: number; dy: number; score: number } {
  const w = O.width
  const h = O.height
  const go = grayOf(O)
  const gn = grayOf(N)
  const k = Math.max(1, Math.ceil(Math.max(w, h) / 384))
  let cx = 0
  let cy = 0
  if (k > 1) {
    const so = shrink(go, w, h, k)
    const sn = shrink(gn, w, h, k)
    const sr = shrink(ring, w, h, k)
    const r2 = new Uint8Array(sr.v.length)
    for (let i = 0; i < r2.length; i++) r2[i] = sr.v[i] > 0.999 ? 1 : 0
    const ma = ringMean(so.v, r2)
    const mb = ringMean(sn.v, r2)
    const R = Math.ceil(range / k) + 1
    let best = Infinity
    for (let sy = -R; sy <= R; sy++)
      for (let sx = -R; sx <= R; sx++) {
        const v = shiftScore(so.v, sn.v, r2, so.w, so.h, sx, sy, 1, ma, mb)
        if (v < best) (best = v), (cx = sx * k), (cy = sy * k)
      }
  }
  let cnt = 0
  for (let i = 0; i < ring.length; i++) cnt += ring[i]
  const step = Math.max(1, Math.floor(Math.sqrt(cnt / 40000)))
  const ma = ringMean(go, ring)
  const mb = ringMean(gn, ring)
  let best = Infinity
  let dx = 0
  let dy = 0
  const near = k > 1 ? k : range
  const lo = (c: number) => Math.max(-range, c - near)
  const hi = (c: number) => Math.min(range, c + near)
  for (let sy = lo(cy); sy <= hi(cy); sy++)
    for (let sx = lo(cx); sx <= hi(cx); sx++) {
      const v = shiftScore(go, gn, ring, w, h, sx, sy, step, ma, mb)
      if (v < best - 1e-9 || (Math.abs(v - best) <= 1e-9 && Math.abs(sx) + Math.abs(sy) < Math.abs(dx) + Math.abs(dy))) (best = v), (dx = sx), (dy = sy)
    }
  return { dx, dy, score: best }
}
export function shiftImg(N: Img, dx: number, dy: number): Img {
  if (!dx && !dy) return N
  const w = N.width
  const h = N.height
  const out = new Uint8ClampedArray(N.data.length)
  for (let y = 0; y < h; y++) {
    const yy = Math.max(0, Math.min(h - 1, y + dy))
    for (let x = 0; x < w; x++) {
      const xx = Math.max(0, Math.min(w - 1, x + dx))
      const i = (y * w + x) * 4
      const j = (yy * w + xx) * 4
      out[i] = N.data[j]
      out[i + 1] = N.data[j + 1]
      out[i + 2] = N.data[j + 2]
      out[i + 3] = N.data[j + 3]
    }
  }
  return { data: out, width: w, height: h }
}
export function colorMatch(O: Img, N: Img, ring: Uint8Array): { img: Img; gain: number[]; off: number[] } {
  const gain: number[] = []
  const off: number[] = []
  for (let c = 0; c < 3; c++) {
    let so = 0
    let sn = 0
    let qo = 0
    let qn = 0
    let n = 0
    for (let i = 0; i < ring.length; i++) {
      if (!ring[i]) continue
      const a = O.data[i * 4 + c]
      const b = N.data[i * 4 + c]
      so += a
      sn += b
      qo += a * a
      qn += b * b
      n++
    }
    if (!n) {
      gain.push(1)
      off.push(0)
      continue
    }
    const mo = so / n
    const mn = sn / n
    const sdo = Math.sqrt(Math.max(0, qo / n - mo * mo))
    const sdn = Math.sqrt(Math.max(0, qn / n - mn * mn))
    const g = sdn < 1 || sdo < 1 ? 1 : Math.max(0.6, Math.min(1.6, sdo / sdn))
    gain.push(g)
    off.push(mo - mn * g)
  }
  const out = new Uint8ClampedArray(N.data.length)
  for (let i = 0; i < out.length; i += 4) {
    out[i] = N.data[i] * gain[0] + off[0]
    out[i + 1] = N.data[i + 1] * gain[1] + off[1]
    out[i + 2] = N.data[i + 2] * gain[2] + off[2]
    out[i + 3] = N.data[i + 3]
  }
  return { img: { data: out, width: N.width, height: N.height }, gain, off }
}
export function seamDiff(O: Img, N: Img, band: Uint8Array): number {
  const w = O.width
  const h = O.height
  const k = Math.max(1, Math.round(Math.max(w, h) / 256))
  const so = shrink(O.data, w, h, k, 4)
  const sn = shrink(N.data, w, h, k, 4)
  const sb = shrink(band, w, h, k)
  let s = 0
  let n = 0
  for (let i = 0; i < sb.v.length; i++) {
    if (sb.v[i] < 0.5) continue
    for (let c = 0; c < 3; c++) s += Math.abs(so.v[i * 4 + c] - sn.v[i * 4 + c])
    n += 3
  }
  return n ? s / n : 0
}

export interface FitResult {
  ok: boolean
  why?: 'shift' | 'seam'
  data?: Uint8ClampedArray
  dx: number
  dy: number
  seam: number
  gain: number[]
}
export function fitPatch(O: Img, N: Img, boxes: Rect[], feather: number, seamMax = SEAM_MAX): FitResult {
  const w = O.width
  const h = O.height
  const dist = distMap(w, h, boxes)
  const range = Math.max(4, Math.min(16, Math.round(0.02 * Math.max(w, h))))
  const ring = new Uint8Array(w * h)
  const ringA = new Uint8Array(w * h)
  const band = new Uint8Array(w * h)
  let nRing = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const d = dist[i]
      if (d < feather * 0.5) continue
      if (O.data[i * 4 + 3] < 255) continue
      ring[i] = 1
      nRing++
      if (x >= range && y >= range && x < w - range && y < h - range) ringA[i] = 1
      if (d < feather * 2) band[i] = 1
    }
  let dx = 0
  let dy = 0
  let Nm = N
  let gain = [1, 1, 1]
  let seam = 0
  if (nRing >= 200) {
    const s = findShift(O, N, ringA.some((v) => v) ? ringA : ring, range)
    dx = s.dx
    dy = s.dy
    if (Math.abs(dx) >= range || Math.abs(dy) >= range) return { ok: false, why: 'shift', dx, dy, seam: 0, gain }
    const cm = colorMatch(O, shiftImg(N, dx, dy), ring)
    Nm = cm.img
    gain = cm.gain
    seam = seamDiff(O, Nm, band.some((v) => v) ? band : ring)
    if (seam > seamMax) return { ok: false, why: 'seam', dx, dy, seam, gain }
  }
  const m = featherMask(dist, feather)
  const out = new Uint8ClampedArray(O.data)
  for (let i = 0; i < m.length; i++) {
    const a = m[i]
    if (!a) continue
    const j = i * 4
    for (let c = 0; c < 4; c++) out[j + c] = O.data[j + c] * (1 - a) + Nm.data[j + c] * a
  }
  return { ok: true, data: out, dx, dy, seam, gain }
}
