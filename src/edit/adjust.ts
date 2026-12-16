import type { Box } from './logic'
import type { Expand } from '../lib/rules'

export interface Adjust {
  bloom: number
  bright: number
  contrast: number
  sat: number
  shadows: number
  highlights: number
  temp: number
  tint: number
  vignette: number
  colorize: boolean
  hue: number
}
export const ADJ0: Adjust = { bloom: 0, bright: 0, contrast: 0, sat: 0, shadows: 0, highlights: 0, temp: 0, tint: 0, vignette: 0, colorize: false, hue: 30 }
export type AdjKey = 'bloom' | 'bright' | 'contrast' | 'sat' | 'shadows' | 'highlights' | 'temp' | 'tint' | 'vignette'
export const ADJ_KEYS: { k: AdjKey; label: string; min: number; max: number }[] = [
  { k: 'bloom', label: '光晕', min: 0, max: 100 },
  { k: 'bright', label: '曝光', min: -100, max: 100 },
  { k: 'contrast', label: '对比', min: -100, max: 100 },
  { k: 'sat', label: '饱和', min: -100, max: 100 },
  { k: 'shadows', label: '阴影', min: -100, max: 100 },
  { k: 'highlights', label: '高光', min: -100, max: 100 },
  { k: 'temp', label: '色温', min: -100, max: 100 },
  { k: 'tint', label: '色调', min: -100, max: 100 },
  { k: 'vignette', label: '暗角', min: 0, max: 100 },
]
export function isPlain(a: Adjust): boolean {
  return !a.colorize && ADJ_KEYS.every(({ k }) => !a[k])
}

function hueRgb(h: number): [number, number, number] {
  const x = (((h % 360) + 360) % 360) / 60
  const f = x - Math.floor(x)
  switch (Math.floor(x) % 6) {
    case 0:
      return [1, f, 0]
    case 1:
      return [1 - f, 1, 0]
    case 2:
      return [0, 1, f]
    case 3:
      return [0, 1 - f, 1]
    case 4:
      return [f, 0, 1]
    default:
      return [1, 0, 1 - f]
  }
}

function bloomMap(d: Uint8ClampedArray, w: number, h: number): { sw: number; sh: number; f: number; m: Float32Array } {
  const f = Math.max(1, Math.ceil(Math.max(w, h) / 256))
  const sw = Math.ceil(w / f)
  const sh = Math.ceil(h / f)
  const m = new Float32Array(sw * sh * 3)
  const t = new Float32Array(m.length)
  const cnt = new Float32Array(sw * sh)
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / f) * sw
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
      const k = l > 150 ? (l - 150) / 105 : 0
      const c = row + Math.floor(x / f)
      m[c * 3] += d[i] * k
      m[c * 3 + 1] += d[i + 1] * k
      m[c * 3 + 2] += d[i + 2] * k
      cnt[c]++
    }
  }
  for (let p = 0; p < sw * sh; p++) {
    const c = cnt[p] || 1
    m[p * 3] /= c
    m[p * 3 + 1] /= c
    m[p * 3 + 2] /= c
  }
  const r = Math.max(2, Math.round(Math.max(sw, sh) * 0.05))
  const win = 2 * r + 1
  const box = (src: Float32Array, dst: Float32Array, n: number, step: number, lines: number, lstep: number) => {
    for (let l = 0; l < lines; l++) {
      for (let c = 0; c < 3; c++) {
        const base = l * lstep * 3 + c
        let acc = 0
        for (let j = -r; j <= r; j++) acc += src[base + Math.min(n - 1, Math.max(0, j)) * step * 3]
        for (let j = 0; j < n; j++) {
          dst[base + j * step * 3] = acc / win
          acc += src[base + Math.min(n - 1, j + r + 1) * step * 3] - src[base + Math.max(0, j - r) * step * 3]
        }
      }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    box(m, t, sw, 1, sh, sw)
    box(t, m, sh, sw, sw, 1)
  }
  return { sw, sh, f, m }
}

export function adjustPixels(d: Uint8ClampedArray, w: number, h: number, a: Adjust): void {
  if (isPlain(a)) return
  const gain = 2 ** ((a.bright / 100) * 1.2)
  const kc = a.contrast >= 0 ? 1 + (a.contrast / 100) * 1.5 : 1 + (a.contrast / 100) * 0.9
  const ks = 1 + a.sat / 100
  const sh = (a.shadows / 100) * 70
  const hi = (a.highlights / 100) * 70
  const tr = a.temp * 0.4
  const tg = a.temp * 0.08
  const tb = -a.temp * 0.4
  const tgn = -a.tint * 0.3
  const tmg = a.tint * 0.15
  const vg = (a.vignette / 100) * 0.75
  const bl = (a.bloom / 100) * 1.5
  const bm = bl ? bloomMap(d, w, h) : null
  const hc = hueRgb(a.hue)
  const cx = w / 2
  const cy = h / 2
  const rmax = Math.sqrt(cx * cx + cy * cy) || 1
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      let r = d[i] * gain
      let g = d[i + 1] * gain
      let b = d[i + 2] * gain
      r = (r - 128) * kc + 128
      g = (g - 128) * kc + 128
      b = (b - 128) * kc + 128
      const l = 0.299 * r + 0.587 * g + 0.114 * b
      r = l + (r - l) * ks
      g = l + (g - l) * ks
      b = l + (b - l) * ks
      if (sh || hi) {
        const lc = Math.min(1, Math.max(0, l / 255))
        const e = sh * (1 - lc) * (1 - lc) + hi * lc * lc
        r += e
        g += e
        b += e
      }
      if (a.colorize) {
        const lc = Math.min(1, Math.max(0, (0.299 * r + 0.587 * g + 0.114 * b) / 255))
        if (lc < 0.5) {
          const u = lc * 2
          r = hc[0] * u * 255
          g = hc[1] * u * 255
          b = hc[2] * u * 255
        } else {
          const v = lc * 2 - 1
          r = (hc[0] + (1 - hc[0]) * v) * 255
          g = (hc[1] + (1 - hc[1]) * v) * 255
          b = (hc[2] + (1 - hc[2]) * v) * 255
        }
      }
      r += tr + tmg
      g += tg + tgn
      b += tb + tmg
      if (bm) {
        const fx = Math.min(bm.sw - 1, Math.max(0, (x + 0.5) / bm.f - 0.5))
        const fy = Math.min(bm.sh - 1, Math.max(0, (y + 0.5) / bm.f - 0.5))
        const x0 = Math.floor(fx)
        const y0 = Math.floor(fy)
        const x1 = Math.min(bm.sw - 1, x0 + 1)
        const y1 = Math.min(bm.sh - 1, y0 + 1)
        const ax = fx - x0
        const ay = fy - y0
        const m = bm.m
        const w00 = (1 - ax) * (1 - ay)
        const w10 = ax * (1 - ay)
        const w01 = (1 - ax) * ay
        const w11 = ax * ay
        const p00 = (y0 * bm.sw + x0) * 3
        const p10 = (y0 * bm.sw + x1) * 3
        const p01 = (y1 * bm.sw + x0) * 3
        const p11 = (y1 * bm.sw + x1) * 3
        r += bl * (m[p00] * w00 + m[p10] * w10 + m[p01] * w01 + m[p11] * w11)
        g += bl * (m[p00 + 1] * w00 + m[p10 + 1] * w10 + m[p01 + 1] * w01 + m[p11 + 1] * w11)
        b += bl * (m[p00 + 2] * w00 + m[p10 + 2] * w10 + m[p01 + 2] * w01 + m[p11 + 2] * w11)
      }
      if (vg) {
        const dx = x - cx
        const dy = y - cy
        const t = Math.sqrt(dx * dx + dy * dy) / rmax
        const s = t <= 0.35 ? 0 : t >= 1 ? 1 : ((t - 0.35) / 0.65) ** 2 * (3 - 2 * ((t - 0.35) / 0.65))
        const f = 1 - vg * s
        r *= f
        g *= f
        b *= f
      }
      d[i] = r
      d[i + 1] = g
      d[i + 2] = b
    }
  }
}

export const OUT_LIMIT = 1
export const CROP_MIN = 0.05
export type CropGrip = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e' | 'move'
export function dragCrop(b: Box, g: CropGrip, dx: number, dy: number, out: { x: number; y: number }): Box {
  const ox = Math.max(0, Math.min(OUT_LIMIT, out.x))
  const oy = Math.max(0, Math.min(OUT_LIMIT, out.y))
  let x1 = b.x
  let y1 = b.y
  let x2 = b.x + b.w
  let y2 = b.y + b.h
  if (g === 'move') {
    const nx = b.w > 1 + 2 * ox ? b.x : Math.max(-ox, Math.min(1 + ox - b.w, b.x + dx))
    const ny = b.h > 1 + 2 * oy ? b.y : Math.max(-oy, Math.min(1 + oy - b.h, b.y + dy))
    return { x: nx + 0, y: ny + 0, w: b.w, h: b.h }
  }
  if (g.includes('w')) x1 = Math.max(-ox, Math.min(x2 - CROP_MIN, x1 + dx))
  if (g.includes('e')) x2 = Math.min(1 + ox, Math.max(x1 + CROP_MIN, x2 + dx))
  if (g.includes('n')) y1 = Math.max(-oy, Math.min(y2 - CROP_MIN, y1 + dy))
  if (g.includes('s')) y2 = Math.min(1 + oy, Math.max(y1 + CROP_MIN, y2 + dy))
  return { x: x1 + 0, y: y1 + 0, w: x2 - x1, h: y2 - y1 }
}
const r4 = (v: number) => Math.round(v * 10000) / 10000
export function cropMode(b: Box): { mode: 'crop' | 'expand' | 'none'; expand?: Expand; mixed?: boolean } {
  const e: Expand = { left: r4(Math.max(0, -b.x)), right: r4(Math.max(0, b.x + b.w - 1)), top: r4(Math.max(0, -b.y)), bottom: r4(Math.max(0, b.y + b.h - 1)) }
  const out = [e.left, e.right, e.top, e.bottom].some((v) => v > 0.01)
  if (out) {
    const mixed = b.x > 0.01 || b.y > 0.01 || b.x + b.w < 0.99 || b.y + b.h < 0.99
    for (const k of ['left', 'right', 'top', 'bottom'] as const) if (e[k] <= 0.01) e[k] = 0
    return { mode: 'expand', expand: e, mixed }
  }
  if (b.x < 0.01 && b.y < 0.01 && b.x + b.w > 0.99 && b.y + b.h > 0.99) return { mode: 'none' }
  return { mode: 'crop' }
}
