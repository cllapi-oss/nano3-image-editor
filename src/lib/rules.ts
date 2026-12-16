import { brand, money } from './brand'
import type { Money } from '../host/types'
import { metaOf } from './site'

export const IRAT = ['1:1', '3:4', '4:3', '9:16', '16:9', '2:3', '3:2']
export const VRAT = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
export const REF_BYTES = 10 * 1024 * 1024
export const MAX_COUNT = 10
export const MAX_REFS = 100
export const MAX_TOTAL = 100
export const CHAT_MAX_IMG = 10
export const CHAT_MAX_BYTES = 20 * 1024 * 1024
export const CHAT_VIDEO_BYTES = 100 * 1024 * 1024
export const AUTO = 'auto'

export interface ImageModel {
  name: string
  price: number
  prices?: Record<string, number>
  tiers: string[]
  ref: number
  maxRef: number
  img: string
  layers?: boolean
  lflat?: boolean
  money?: Money
  tool?: ToolKind
  tok?: TokPricing
}
export interface TokPricing {
  price: number
  out: Record<string, Record<string, Record<string, number>>>
  quals: [string, string][]
}

export type ToolKind = 'outpaint' | 'upscale' | 'enhance'
export interface Expand {
  top: number
  bottom: number
  left: number
  right: number
}
export type ToolReq =
  | { kind: 'outpaint'; ratio?: string; expand?: Expand }
  | { kind: 'upscale'; scale: 2 | 4 }
  | { kind: 'enhance' }
export function toolTitle(t: ToolReq): string {
  if (t.kind === 'upscale') return `高清放大 ×${t.scale}`
  if (t.kind === 'enhance') return '高清增强'
  return t.ratio ? `扩图 · ${t.ratio}` : '扩图'
}
export function toolDetail(t: ToolReq): string {
  if (t.kind !== 'outpaint' || !t.expand) return toolTitle(t)
  const e = t.expand
  const p = (v: number) => Math.round(v * 100) + '%'
  return `扩图 · 上 ${p(e.top)} · 下 ${p(e.bottom)} · 左 ${p(e.left)} · 右 ${p(e.right)}`
}
export function toolBusy(t: ToolReq): string {
  return t.kind === 'outpaint' ? '扩图中' : t.kind === 'enhance' ? '高清增强中（约 3 分钟）' : '高清放大中'
}

export const LAYER_MAX = [5, 10, 20, 30, 50, 100]
export const LAYER_DEFAULT = 30

export interface VideoModel {
  name: string
  prices: Record<string, number>
  res: string[]
  durs: number[]
  price: number
  img: string
  money?: Money
}

export interface ChatModel {
  name: string
  gids: number[]
  inp: number
  out: number
  vision: boolean
}

export interface Catalog {
  image: ImageModel[]
  video: VideoModel[]
  chat: ChatModel[]
  audio?: AudioModel[]
  cutout?: ImageModel[]
  tools?: ImageModel[]
}
export interface AudioModel {
  name: string
  audio: 'music' | 'speech'
  price: number
  img: string
  label?: string
  short?: string
  per?: 'call' | 'minute'
  tracks?: number
  chatPrice?: number
  priceNote?: string
  money?: Money
}
export function audioLabel(m: Pick<AudioModel, 'audio' | 'label'> | undefined, kind: 'music' | 'speech' = m?.audio || 'music'): string {
  return m?.label || (kind === 'music' ? '写歌' : '语音')
}
export function audioPerMinute(m: Pick<AudioModel, 'audio' | 'per'>): boolean {
  return (m.per || (m.audio === 'speech' ? 'minute' : 'call')) === 'minute'
}
export function tracksText(m: Pick<AudioModel, 'tracks'> | undefined): string {
  return m && m.tracks && m.tracks > 1 ? `通常出 ${m.tracks} 首` : ''
}

export interface ImageParams {
  model: string
  size: string
  ratio: string
  count: number
  multi?: 'fuse' | 'each'
  lmax?: number
  ltext?: boolean
  bg?: 'opaque' | 'transparent' | 'auto'
  fmt?: 'image' | 'gif'
  q?: string
  ofmt?: string
  cx?: string
  md?: string
  gfn?: number
  gfd?: number
  gsz?: string
}
export interface ImageOpts {
  quality: string
  output_format: string
  complexity: string
  moderation: string
  background?: string
  size?: string
  frame_count?: number
  frame_duration_ms?: number
}
export const TOK_BG: [string, string][] = [['opaque', '不透明'], ['transparent', '透明'], ['auto', '自动']]
export const OUT_FORMATS: [string, string][] = [['png', 'PNG'], ['jpeg', 'JPEG'], ['webp', 'WebP']]
export const TOK_FORMATS: [string, string][] = [...OUT_FORMATS, ['gif', 'GIF 动图']]
export const GIF_FRAMES = [2, 4, 6, 8, 9, 12, 16]
export const GIF_DURS = [100, 150, 200, 300, 500]
export const GIF_SIZES: [string, string][] = [['384x384', '384×384'], ['512x512', '512×512'], ['768x768', '768×768'], ['768x432', '768×432 横'], ['432x768', '432×768 竖']]
export const GIF_DEF = { frames: 9, dur: 200, size: '512x512' }
export function gifGrid(frames: number): [number, number] {
  return frames <= 8 ? [4, 2] : frames === 9 ? [3, 3] : frames <= 12 ? [4, 3] : [4, 4]
}
export function gifSizeOff(frames: number, size: string): string {
  const [w, h] = String(size).split('x').map((x) => +x)
  if (!(w > 0 && h > 0)) return '尺寸不对'
  const [c, r] = gifGrid(frames)
  const ok = (W: number, H: number) => W <= 3840 && H <= 3840 && W * H <= 8294400 && Math.max(W, H) / Math.min(W, H) <= 3
  if (ok(c * w, r * h) || ok(r * w, c * h)) return ''
  return `${frames} 帧拼起来太大，这个尺寸用不了；减少帧数或换小一点的尺寸`
}
const gifFrames = (v: unknown) => (Number.isInteger(v) && (v as number) >= 2 && (v as number) <= 16 ? (v as number) : GIF_DEF.frames)
const gifDur = (v: unknown) => (typeof v === 'number' && v >= 20 && v <= 2000 ? Math.round(v / 10) * 10 : GIF_DEF.dur)
export function gifOpts(p: Pick<ImageParams, 'gfn' | 'gfd' | 'gsz'>): { size: string; frame_count: number; frame_duration_ms: number } {
  const n = gifFrames(p.gfn)
  let sz = GIF_SIZES.some((x) => x[0] === p.gsz) ? p.gsz! : GIF_DEF.size
  if (gifSizeOff(n, sz)) sz = GIF_DEF.size
  return { size: sz, frame_count: n, frame_duration_ms: gifDur(p.gfd) }
}
export function optsParams(o: ImageOpts | undefined): Partial<ImageParams> {
  if (!o) return {}
  return { q: o.quality, ofmt: o.output_format, cx: o.complexity, md: o.moderation, ...(o.output_format === 'gif' ? { gfn: o.frame_count, gfd: o.frame_duration_ms, gsz: o.size } : {}) }
}
export function switchOut(sn: { size?: string; ratio: string; bg?: boolean; gif?: boolean; opts?: ImageOpts }, m: ImageModel): { opts?: ImageOpts; gif?: boolean } {
  const wasGif = !!sn.gif || sn.opts?.output_format === 'gif'
  if (m.tok) {
    const o = sn.opts || imageOpts({ model: m.name, size: sn.size || '1K', ratio: sn.ratio, count: 1, bg: sn.bg && !wasGif ? 'transparent' : undefined, ofmt: wasGif ? 'gif' : undefined }, m)
    return o ? { opts: o } : {}
  }
  return wasGif && gifOK(m.name) ? { gif: true } : {}
}
export function tokGif(p: Pick<ImageParams, 'model' | 'ofmt'>): boolean {
  return !!metaOf(p.model).tok && p.ofmt === 'gif'
}
export function gifTokens(m: ImageModel, p: Pick<ImageParams, 'q' | 'gfn' | 'gfd' | 'gsz'>): number {
  const g = gifOpts(p)
  const [w, h] = g.size.split('x').map((x) => +x)
  const t = m.tok?.out['1:1']
  const q = qualOf(m, p.q)
  const mid = t?.medium?.['1K']
  const qv = t?.[q === 'auto' ? 'medium' : q]?.['1K']
  const qf = mid && qv ? qv / mid : 1
  return Math.ceil((245 * g.frame_count * w * h / 262144) * qf)
}
export const COMPLEXITY: [string, string][] = [['low', '低'], ['medium', '中'], ['high', '高']]
export const MODERATION: [string, string][] = [['low', '宽松'], ['auto', '标准']]
const pickOf = (list: [string, string][], v: string | undefined, def: string) => (list.some((x) => x[0] === v) ? v! : def)
export function qualOf(m: ImageModel | undefined, q: string | undefined): string {
  const qs = m?.tok?.quals || []
  return qs.some((x) => x[0] === q) ? q! : qs.some((x) => x[0] === 'medium') ? 'medium' : qs[0]?.[0] || 'medium'
}
export function imageOpts(p: ImageParams, m: ImageModel | undefined): ImageOpts | undefined {
  if (!m || !m.tok || m.layers) return undefined
  let f = pickOf(TOK_FORMATS, p.ofmt, 'png')
  if (f === 'jpeg' && outOf(p).bg) f = 'png'
  const o: ImageOpts = { quality: qualOf(m, p.q), output_format: f, complexity: pickOf(COMPLEXITY, p.cx, 'high'), moderation: pickOf(MODERATION, p.md, 'low') }
  if (f === 'gif') return { ...o, ...gifOpts(p) }
  if (bgNow(p.model, p.size)) o.background = pickOf(TOK_BG, p.bg, 'auto')
  return o
}
export function qualAuto(o: ImageOpts | undefined): boolean {
  return !!o && o.quality === 'auto'
}
export function optsText(o: ImageOpts | undefined, m?: ImageModel): string {
  if (!o) return ''
  const qn = (m?.tok?.quals || []).find((x) => x[0] === o.quality)?.[1] || o.quality
  const parts = ['质量 ' + qn, o.output_format === 'gif' ? `GIF ${o.frame_count} 帧 · ${o.frame_duration_ms}ms · ${String(o.size || '').replace('x', '×')}` : (OUT_FORMATS.find((x) => x[0] === o.output_format) || [o.output_format, o.output_format])[1]]
  if (o.background) parts.push('背景 ' + (TOK_BG.find((x) => x[0] === o.background)?.[1] || o.background))
  if (o.complexity !== 'high') parts.push('构图规划 ' + (COMPLEXITY.find((x) => x[0] === o.complexity)?.[1] || o.complexity))
  if (o.moderation !== 'low') parts.push('审核 ' + (MODERATION.find((x) => x[0] === o.moderation)?.[1] || o.moderation))
  return parts.join(' · ')
}
export function gifOK(name: string): boolean {
  return !!metaOf(name).gif
}
export function bgNow(name: string, size: string): boolean {
  const m = metaOf(name) as { bg?: boolean; bg1K?: number; bgNo?: string[] }
  const sz = String(size).toUpperCase()
  return !!m.bg && (!m.bg1K || sz === '1K') && (m.bgNo || []).indexOf(sz) < 0
}
export function outOf(p: ImageParams): { bg?: boolean; gif?: boolean } {
  if (gifOK(p.model) && p.fmt === 'gif') return { gif: true }
  if (tokGif(p)) return {}
  if (bgNow(p.model, p.size) && p.bg === 'transparent') return { bg: true }
  return {}
}

export function ratiosOf(name: string): string[] {
  return metaOf(name).ratios || IRAT
}
export function ratioOff(name: string, r: string, size: string): boolean {
  const o = metaOf(name).ratioOff?.[String(size).toUpperCase()]
  return !!(o && o.indexOf(r) >= 0)
}
export function autoOK(name: string, refCount: number): boolean {
  return !!metaOf(name).autoRef && refCount > 0
}
export function rnum(r: string): number {
  const a = String(r).split(':')
  return +a[0] / +a[1]
}
export function nearRatio(name: string, r: string, size: string): string {
  const list = ratiosOf(name).filter((x) => !ratioOff(name, x, size))
  const v = rnum(r)
  if (!(v > 0)) return '1:1'
  return list.reduce((b, x) => (Math.abs(rnum(x) - v) < Math.abs(rnum(b) - v) ? x : b), list[0] || '1:1')
}
export function maxRefOf(m: ImageModel | undefined): number {
  return (m && m.maxRef) || 6
}
export function refTotalBytes(name: string): number {
  return (metaOf(name).refTotalMB || 0) * 1048576
}

const TIER_ORDER = ['auto', '1K', '1.5K', '2K', '3K', '4K', '8K']
function tierRank(t: string): number {
  const i = TIER_ORDER.indexOf(String(t).toUpperCase() === 'AUTO' ? 'auto' : String(t).toUpperCase())
  return i < 0 ? 99 : i
}
export function nearTier(tiers: string[], size: string): string {
  if (tiers.indexOf(size) >= 0) return size
  const r = tierRank(size)
  const lower = tiers.filter((t) => tierRank(t) <= r)
  if (lower.length) return lower.reduce((b, t) => (tierRank(t) > tierRank(b) ? t : b), lower[0])
  return tiers[0]
}

export function ratioLabel(r: string): string {
  return r === AUTO ? '跟原图' : r
}

export function fixImageParams(p: ImageParams, m: ImageModel | undefined, refCount: number): { params: ImageParams; notices: string[] } {
  const notices: string[] = []
  const next = { ...p }
  if (!m) return { params: next, notices }
  next.model = m.name
  if (m.tiers.indexOf(next.size) < 0) {
    const s = nearTier(m.tiers, next.size)
    notices.push(`清晰度已从 ${next.size} 改成 ${s}`)
    next.size = s
  }
  if (m.layers) {
    next.count = 1
    if (LAYER_MAX.indexOf(+next.lmax!) < 0) next.lmax = LAYER_DEFAULT
    next.ltext = !!next.ltext
    return { params: next, notices }
  }
  if (next.ratio === AUTO) {
    if (!autoOK(m.name, refCount)) {
      next.ratio = '1:1'
      if (refCount > 0) notices.push('这条线路不支持「跟原图」，比例已改成 1:1')
    }
  } else if (ratiosOf(m.name).indexOf(next.ratio) < 0 || ratioOff(m.name, next.ratio, next.size)) {
    const r = nearRatio(m.name, next.ratio, next.size)
    if (r !== next.ratio) notices.push(`比例已从 ${next.ratio} 改成 ${r}`)
    next.ratio = r
  }
  const c = Math.max(1, Math.min(MAX_COUNT, Math.round(+next.count || 1)))
  next.count = c
  return { params: next, notices }
}

export function isEach(m: ImageModel | undefined, p: ImageParams, refCount: number): boolean {
  return !!m && !m.layers && refCount >= 2 && p.multi === 'each'
}
export function imageCountTotal(m: ImageModel | undefined, p: ImageParams, refCount: number): number {
  if (m && m.layers) return m.lflat ? 1 : p.lmax || LAYER_DEFAULT
  return isEach(m, p, refCount) ? refCount * p.count : p.count
}
export function imageTotalAll(m: ImageModel | undefined, p: ImageParams, refCount: number): number {
  if (isEach(m, p, refCount)) return imageTotal(m, p, 1) * refCount
  return imageTotal(m, p, refCount)
}

export function unitPrice(m: ImageModel | undefined, size: string, p?: Pick<ImageParams, 'ratio' | 'q'> & Partial<Pick<ImageParams, 'ofmt' | 'gfn' | 'gfd' | 'gsz'>>): number {
  if (!m) return 0
  const k = String(size).toUpperCase()
  if (m.tok && p && p.ofmt === 'gif' && !m.layers) return m.tok.price * gifTokens(m, p)
  if (m.tok) {
    const t = m.tok.out[!p || p.ratio === AUTO ? '1:1' : p.ratio] || m.tok.out['1:1']
    const n = t && (t[qualOf(m, p?.q)] || t.medium)?.[k]
    if (n != null) return m.tok.price * n
  }
  return m.prices && m.prices[k] != null ? m.prices[k] : m.price
}
export function priceText(m: ImageModel): string {
  const u = m.lflat ? '层' : '张'
  if (m.prices && Object.keys(m.prices).length) {
    const vs = Object.values(m.prices)
    const lo = Math.min(...vs)
    const hi = Math.max(...vs)
    return lo === hi ? `${cost(lo, m)} / ${u}` : `${cost(lo, m)}～${cost(hi, m)} / ${u}`
  }
  return `${cost(m.price, m)} / ${u}`
}
export function imageTotal(m: ImageModel | undefined, p: ImageParams, refCount: number): number {
  if (!m) return 0
  if (m.layers && m.lflat) return unitPrice(m, p.size) + (m.ref ? m.ref * Math.min(1, refCount) : 0)
  if (m.layers) return unitPrice(m, p.size) * (p.lmax || LAYER_DEFAULT) + (m.ref ? m.ref * Math.min(1, refCount) : 0)
  return (unitPrice(m, p.size, p) + (m.ref ? m.ref * refCount : 0)) * p.count
}

export interface RefLike {
  bytes: number
}
export function capRefs<T extends RefLike>(current: T[], incoming: T[], m: ImageModel | undefined, siblingHint: string): { ok: T[]; notices: string[] } {
  const notices: string[] = []
  if (!m) return { ok: incoming, notices }
  const max = maxRefOf(m)
  let room = max - current.length
  let ok = incoming
  if (room <= 0) {
    notices.push(`这条线路最多 ${max} 张参考图${siblingHint}`)
    return { ok: [], notices }
  }
  if (ok.length > room) {
    notices.push(`这条线路最多 ${max} 张参考图，多出的 ${ok.length - room} 张没有加上${siblingHint}`)
    ok = ok.slice(0, room)
  }
  const lim = refTotalBytes(m.name)
  if (lim) {
    let used = current.reduce((s, r) => s + r.bytes, 0)
    const kept: T[] = []
    for (const r of ok) {
      if (used + r.bytes <= lim) {
        used += r.bytes
        kept.push(r)
      }
    }
    if (kept.length < ok.length) notices.push(`参考图合计超过 ${lim / 1048576}MB，有 ${ok.length - kept.length} 张没有加上`)
    ok = kept
  }
  room = 0
  return { ok, notices }
}
export function trimRefs<T extends RefLike>(refs: T[], m: ImageModel | undefined): { refs: T[]; notices: string[] } {
  if (!m) return { refs, notices: [] }
  const notices: string[] = []
  let out = refs
  const max = maxRefOf(m)
  if (out.length > max) {
    out = out.slice(0, max)
    notices.push(`这条线路最多 ${max} 张参考图，已保留前 ${max} 张`)
  }
  const lim = refTotalBytes(m.name)
  if (lim) {
    let used = 0
    const kept: T[] = []
    for (const r of out) {
      if (used + r.bytes <= lim) {
        used += r.bytes
        kept.push(r)
      } else break
    }
    if (kept.length < out.length) notices.push(`参考图合计超过 ${lim / 1048576}MB，已保留前 ${kept.length} 张`)
    out = kept
  }
  return { refs: out, notices }
}

export type PlayMode = 'i2v' | 'flf' | 't2v' | 'ref' | 'v2v'
export const PLAY_LABEL: Record<PlayMode, string> = { i2v: '图生视频', flf: '首尾帧', t2v: '文生视频', ref: '图生视频 · 只当参考', v2v: '视频编辑（参考视频）' }
export function playMenuOf(name: string): PlayMode[] {
  const ms = playModesOf(name)
  return ms.filter((p) => p !== 'ref' || ms.indexOf('i2v') < 0)
}
const PLAY_TAB_ORDER: PlayMode[] = ['t2v', 'i2v', 'flf', 'ref', 'v2v']
export function playTabsOf(name: string): PlayMode[] {
  const ms = playModesOf(name)
  return PLAY_TAB_ORDER.filter((p) => ms.indexOf(p) >= 0)
}
export function playTabLabel(p: PlayMode, name: string): string {
  if (p === 'ref') return playModesOf(name).indexOf('i2v') >= 0 ? '只当参考' : '参考图生视频'
  return { t2v: '文生视频', i2v: '图生视频', flf: '首尾帧', v2v: '视频编辑' }[p]
}
export function hasRefMode(name: string): boolean {
  return playModesOf(name).indexOf('ref') >= 0
}
export function refImgMax(name: string): number {
  return metaOf(name).refImgs || 9
}

export interface VideoParams {
  model: string
  play: PlayMode
  ratio: string
  dur: number
  res: string
  sound?: boolean
}

const PLAY_ORDER: PlayMode[] = ['i2v', 'flf', 't2v', 'ref', 'v2v']
export function playModesOf(name: string): PlayMode[] {
  const m = metaOf(name)
  if (m.plays && m.plays.length) return PLAY_ORDER.filter((p) => m.plays!.indexOf(p) >= 0)
  if (m.simple) return ['i2v', 't2v']
  const out: PlayMode[] = ['i2v', 'flf', 't2v']
  if (m.refImgs) out.push('ref')
  if (m.refVideoSec) out.push('v2v')
  return out
}
export function frameSlots(play: PlayMode, name = ''): number {
  return play === 'flf' ? 2 : play === 'i2v' ? 1 : play === 'ref' ? refImgMax(name) : 0
}
export function hasFirstFrame(play: PlayMode, refCount: number): boolean {
  return (play === 'i2v' || play === 'flf') && refCount > 0
}
export function durRange(name: string): [number, number] | null {
  const r = metaOf(name).durRange
  return r && r.length === 2 ? [r[0], r[1]] : null
}
export function videoAdaptive(name: string, hasFrame: boolean): boolean {
  return !!metaOf(name).autoRatio && hasFrame
}

export const REF_VIDEO_BYTES = 50 * 1024 * 1024
export function refVideoOK(name: string): boolean {
  return playModesOf(name).indexOf('v2v') >= 0
}
export function refVideoMaxSec(name: string): number {
  return metaOf(name).refVideoSec || 15
}
export function refVideoMinSec(name: string): number {
  const v = Number(metaOf(name).refVideoMinSec)
  return v > 1 ? v : 1
}
export function refVideoDurOK(name: string, dur: number): boolean {
  return dur >= refVideoMinSec(name) && dur <= refVideoMaxSec(name) + 0.5
}
export function secText(dur: number, min = 0, max = Infinity): string {
  const r = dur < min ? Math.floor(dur * 10) / 10 : dur > max ? Math.ceil(dur * 10) / 10 : Math.round(dur * 10) / 10
  return String(r)
}
export function refVideoSecText(name: string): string {
  const min = refVideoMinSec(name)
  return min > 1 ? `${min}～${refVideoMaxSec(name)} 秒` : `最长 ${refVideoMaxSec(name)} 秒`
}
export function refVideoDurMsg(name: string, dur: number): string {
  const min = refVideoMinSec(name)
  const max = refVideoMaxSec(name)
  const sec = secText(dur, min, max)
  if (min > 1) return `${name} 的参考视频要 ${min}～${max} 秒，这段 ${sec} 秒`
  return dur < min ? `参考视频至少要 1 秒，这段 ${sec} 秒` : `${name} 的参考视频最长 ${max} 秒，这段 ${sec} 秒`
}
function nearNum(list: number[], v: number): number {
  return list.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), list[0])
}
const RES_ORDER = ['480p', '720p', '1080p']
export function videoRatios(name: string): string[] {
  const r = metaOf(name).ratios
  return Array.isArray(r) ? r : VRAT
}
export function durStepOf(name: string): number {
  const s = metaOf(name).durStep
  return s && s > 0 ? s : 1
}
export function soundOK(name: string): boolean {
  return !!metaOf(name).sound
}
export function fixVideoParams(p: VideoParams, m: VideoModel | undefined, refCount: number, hasRefVideo = false): { params: VideoParams; notices: string[] } {
  const notices: string[] = []
  const next = { ...p }
  if (!m) return { params: next, notices }
  next.model = m.name
  const plays = playModesOf(m.name)
  if (plays.indexOf(next.play) < 0) {
    let np: PlayMode = next.play === 'ref' ? (refCount >= 2 && plays.indexOf('flf') >= 0 ? 'flf' : 'i2v') : refCount > 0 ? 'i2v' : 't2v'
    if (plays.indexOf(np) < 0) {
      const pref: PlayMode[] = refCount >= 2 ? ['ref', 'flf', 'i2v', 'v2v', 't2v'] : refCount > 0 ? ['i2v', 'ref', 'flf', 'v2v', 't2v'] : ['t2v', 'v2v', 'i2v', 'ref', 'flf']
      np = pref.find((p) => plays.indexOf(p) >= 0) || plays[0] || np
    }
    notices.push(`这个模型没有「${PLAY_LABEL[next.play]}」，已改成「${PLAY_LABEL[np]}」`)
    next.play = np
  }
  if (m.res.indexOf(next.res) < 0) {
    const r = RES_ORDER.indexOf(next.res)
    const cands = m.res.filter((x) => RES_ORDER.indexOf(x) <= r)
    const nr = cands.length ? cands[cands.length - 1] : m.res[0]
    notices.push(`清晰度已从 ${next.res} 改成 ${nr}`)
    next.res = nr
  }
  const dr = durRange(m.name)
  if (dr && Number.isInteger(+next.dur) && +next.dur >= dr[0] && +next.dur <= dr[1] && (+next.dur - dr[0]) % durStepOf(m.name) === 0) {
  } else if (m.durs.indexOf(+next.dur) < 0) {
    const nd = nearNum(m.durs, +next.dur)
    notices.push(`时长已从 ${next.dur} 秒改成 ${nd} 秒`)
    next.dur = nd
  }
  const adaptive = videoAdaptive(m.name, hasFirstFrame(next.play, refCount) || hasRefVideo)
  if (adaptive) next.ratio = AUTO
  else {
    const rl = videoRatios(m.name)
    if (!rl.length) next.ratio = AUTO
    else if (next.ratio === AUTO || rl.indexOf(next.ratio) < 0) next.ratio = rl.indexOf('16:9') >= 0 ? '16:9' : rl[0]
  }
  return { params: next, notices }
}
export function videoTotal(m: VideoModel | undefined, p: VideoParams): number {
  if (!m) return 0
  return (m.prices[p.res] || 0) * p.dur
}

export function fmt(v: number, unit?: Money): string {
  const d = (unit || brand().money)?.digits
  if (d != null) return fixedDigits(v, d)
  return (Math.round(v * 1000) / 1000).toFixed(3).replace(/(\.\d\d)0$/, '$1')
}
export function bal2(v: number): string {
  const d = brand().money?.digits
  if (d != null) return fixedDigits(v, d)
  return (Math.round(v * 100) / 100).toFixed(2)
}
export function cost(v: number, m?: { money?: Money } | null): string {
  const u = m?.money
  return money(fmt(v, u), u)
}
function fixedDigits(v: number, d: number): string {
  const n = Math.max(0, Math.min(6, Math.round(d)))
  const p = Math.pow(10, n)
  return (Math.round(v * p) / p).toFixed(n)
}

export const REF_SUM_BYTES = 10 * 1024 * 1024
export function refLimitOf(name: string): number {
  const t = refTotalBytes(name)
  return t && t < REF_SUM_BYTES ? t : REF_SUM_BYTES
}
export function mbText(n: number): string {
  return (Math.ceil((n / 1048576) * 10) / 10).toFixed(1).replace(/\.0$/, '') + 'MB'
}

export const SUNO_VERSIONS = ['V6', 'V6_MINI', 'V6_WILD'] as const
export const SUNO_VER_LABEL: Record<string, string> = { V6: '标准', V6_MINI: '轻量', V6_WILD: '大胆创意' }
export function sunoVerLabel(v: string): string {
  return SUNO_VER_LABEL[v] || v
}
export const SUNO_STYLES = ['华语流行', '民谣木吉他', 'Lo-Fi 爵士', '国风古韵', '轻快电子', '热血摇滚', '治愈钢琴', 'R&B 抒情']
export const TTS_TAGS = ['<laugh>', '<chuckle>', '<sigh>', '<gasp>', '<whisper>', '<short pause>', '<medium pause>', '<long pause>']
export const TTS_TAG_CN: { tag: string; token: string; label: string; say: string }[] = [
  { tag: '<laugh>', token: '[笑]', label: '😄 笑', say: '笑声' },
  { tag: '<chuckle>', token: '[轻笑]', label: '轻笑', say: '轻轻一笑' },
  { tag: '<sigh>', token: '[叹气]', label: '叹气', say: '叹一口气' },
  { tag: '<gasp>', token: '[惊讶吸气]', label: '惊讶吸气', say: '惊讶地倒吸一口气' },
  { tag: '<whisper>', token: '[小声说]', label: '小声说', say: '后面的话小声说' },
  { tag: '<short pause>', token: '[停顿·短]', label: '停顿·短', say: '短暂停顿' },
  { tag: '<medium pause>', token: '[停顿·中]', label: '停顿·中', say: '停顿一会儿' },
  { tag: '<long pause>', token: '[停顿·长]', label: '停顿·长', say: '较长的停顿' },
]
export function ttsToApi(text: string): string {
  let s = String(text || '')
  for (const t of TTS_TAG_CN) {
    const name = t.token.slice(1, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/·/g, '[·・.．]')
    s = s.replace(new RegExp('[\\[【［]\\s*' + name + '\\s*[\\]】］]', 'g'), t.tag)
  }
  return s
}
export const TTS_VOICE_GROUPS: [string, string[]][] = [
  ['常用 / 播客', ['Fola', 'Alnilam', 'Veda', 'Zephyr', 'Kore', 'Puck', 'Aoede', 'Charon']],
  ['教学 / 讲解', ['Bodi', 'Lumi', 'Sadaltager', 'Sola', 'Sulafat', 'Varo']],
  ['广告 / 商业配音', ['Koda', 'Nika', 'Tavi', 'Zeno', 'Arlo', 'Cleo']],
  ['讲故事 / 旁白', ['Achernar', 'Fenrir', 'Leda', 'Orus', 'Umbriel', 'Gacrux', 'Schedar', 'Vindemiatrix']],
  ['更多预置音色', ['Achird', 'Algenib', 'Algieba', 'Autonoe', 'Brio', 'Callirrhoe', 'Cruz', 'Daro', 'Despina', 'Elio', 'Enceladus', 'Enya', 'Enzo', 'Erinome', 'Finn', 'Gero', 'Hali', 'Iapetus', 'Jett', 'Jori', 'Kira', 'Knox', 'Laomedeia', 'Lora', 'Ludo', 'Mako', 'Milo', 'Neno', 'Nyla', 'Olin', 'Pulcherrima', 'Rami', 'Rasalgethi', 'Riko', 'Rina', 'Sadachbia', 'Sami', 'Tari', 'Tova', 'Zali', 'Zubenelgenubi', 'Zuri']],
]
export const TTS_VOICES = TTS_VOICE_GROUPS.flatMap((g) => g[1])
export function voicesOf(name: string): { id: string; name: string }[] | null {
  const v = metaOf(name).voices
  return Array.isArray(v) && v.length ? v : null
}
export function voiceOK(name: string, v: string): boolean {
  const vs = voicesOf(name)
  return vs ? vs.some((x) => x.id === v) : TTS_VOICES.indexOf(v) >= 0
}
export function voiceFix(name: string, v: string, def: string): string {
  const vs = voicesOf(name)
  if (!vs) return v || def
  return vs.some((x) => x.id === v) ? v : vs[0].id
}
export function voiceName(name: string, v: string): string {
  const vs = voicesOf(name)
  return vs ? vs.find((x) => x.id === v)?.name || v : v
}
export function audioNorm(p: AudioParams): AudioParams {
  const vs = voicesOf(p.model)
  const vers = metaOf(p.model).versions
  const two = dialogueOK(p.model)
  if (!vs && !Array.isArray(vers) && two) return p
  const q = { ...p }
  if (vs) {
    q.voice = voiceFix(p.model, p.voice, '')
    q.spk1 = voiceFix(p.model, p.spk1, '')
    q.spk2 = vs.some((x) => x.id === p.spk2) ? p.spk2 : (vs.find((x) => x.id !== q.spk1) || vs[0]).id
  }
  if (Array.isArray(vers)) q.ver = vers.length ? (vers.some((x) => x.id === p.ver) ? p.ver : vers[0].id) : ''
  if (!two) q.ttsMode = 'single'
  return q
}
export function dialogueOK(name: string): boolean {
  return metaOf(name).dialogue !== false
}
export function marksOK(name: string): boolean {
  return metaOf(name).marks !== false
}
export function versionsOf(name: string): { id: string; name: string }[] {
  const v = metaOf(name).versions
  return Array.isArray(v) ? v : SUNO_VERSIONS.map((x) => ({ id: x, name: sunoVerLabel(x) }))
}
export function verName(name: string, v: string): string {
  const vs = metaOf(name).versions
  return Array.isArray(vs) ? vs.find((x) => x.id === v)?.name || v : sunoVerLabel(v)
}
const VOICE_STYLE: Record<string, string> = {
  Zephyr: '女声，明亮', Puck: '男声，欢快', Charon: '男声，知性', Kore: '女声，坚定', Fenrir: '男声，激昂', Leda: '女声，年轻',
  Orus: '男声，沉稳', Aoede: '女声，轻快', Callirrhoe: '女声，随和', Autonoe: '女声，明亮', Enceladus: '男声，气声轻柔', Iapetus: '男声，清晰',
  Umbriel: '男声，随和', Algieba: '男声，圆润', Despina: '女声，圆润', Erinome: '女声，清晰', Algenib: '男声，沙哑', Rasalgethi: '男声，知性',
  Laomedeia: '女声，欢快', Achernar: '女声，柔和', Alnilam: '男声，坚定', Schedar: '男声，平稳', Gacrux: '女声，成熟', Pulcherrima: '女声，直爽',
  Achird: '男声，友好', Zubenelgenubi: '男声，随意', Vindemiatrix: '女声，温柔', Sadachbia: '男声，活泼', Sadaltager: '男声，博学', Sulafat: '女声，温暖',
}
const VOICE_FEMALE = new Set(['Fola', 'Veda', 'Lumi', 'Sola', 'Nika', 'Cleo', 'Enya', 'Hali', 'Jori', 'Kira', 'Lora', 'Nyla', 'Mako', 'Riko', 'Rina', 'Tari', 'Tova', 'Zali', 'Zuri'])
const GROUP_USE: Record<string, string> = { '常用 / 播客': '适合播客', '教学 / 讲解': '适合讲解', '广告 / 商业配音': '适合广告配音', '讲故事 / 旁白': '适合旁白' }
export function voiceDesc(v: string): string {
  if (VOICE_STYLE[v]) return VOICE_STYLE[v]
  const g = TTS_VOICE_GROUPS.find(([, vs]) => vs.includes(v))
  const use = g ? GROUP_USE[g[0]] : ''
  return (VOICE_FEMALE.has(v) ? '女声' : '男声') + (use ? '，' + use : '')
}
export function tempLabel(t: number): string {
  return t < 0.5 ? '平稳' : t <= 1.5 ? '自然' : '丰富'
}
export interface AudioParams {
  model: string
  sunoMode: 'simple' | 'custom'
  title: string
  style: string
  inst: boolean
  ver: string
  vg: '' | 'm' | 'f'
  dur: number | null
  neg: string
  ttsMode: 'single' | 'multi'
  voice: string
  ttsStyle: string
  temp: number
  spk1: string
  spk2: string
  filler: boolean
}
export const AUDIO_DEFAULT: Omit<AudioParams, 'model'> = {
  sunoMode: 'simple', title: '', style: '', inst: false, ver: 'V6', vg: '', dur: null, neg: '',
  ttsMode: 'single', voice: 'Fola', ttsStyle: '', temp: 1, spk1: 'Alnilam', spk2: 'Veda', filler: false,
}
export function isMusic(name: string): boolean {
  return metaOf(name).audio === 'music'
}
export function parseTurns(text: string): { speaker_id: string; text: string }[] {
  const out: { speaker_id: string; text: string }[] = []
  let next = 1
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const m = /^(A|B|1|2|甲|乙|说话人\s*[12])\s*[:：]\s*(.*)$/i.exec(line)
    let who = next
    let t = line
    if (m) {
      who = /^(A|1|甲)$/i.test(m[1]) || /1/.test(m[1]) ? 1 : 2
      t = m[2].trim()
    }
    if (!t) continue
    out.push({ speaker_id: 'Speaker ' + who, text: t })
    next = who === 1 ? 2 : 1
  }
  return out
}
export function audioBody(p: AudioParams, prompt: string): Record<string, unknown> {
  const text = String(prompt || '').trim()
  if (isMusic(p.model)) {
    const vs = metaOf(p.model).versions
    const b: Record<string, unknown> = { model: p.model, instrumental: !!p.inst }
    if (!Array.isArray(vs)) b.version = p.ver || 'V6'
    else if (vs.length) b.version = vs.some((x) => x.id === p.ver) ? p.ver : vs[0].id
    if (p.sunoMode === 'custom') {
      if (p.title.trim()) b.title = p.title.trim()
      if (p.style.trim()) b.style = p.style.trim()
      if (text) b.lyrics = text
      if (p.vg) b.vocal_gender = p.vg
      if (p.dur != null && Number.isFinite(p.dur)) b.duration = Math.max(10, Math.min(360, Math.round(p.dur)))
      if (p.neg.trim()) b.negative_tags = p.neg.trim()
    } else {
      if (text) b.prompt = text
      if (p.style.trim()) b.style = p.style.trim()
    }
    return b
  }
  const say = ttsToApi(text)
  const b: Record<string, unknown> = { model: p.model }
  if (Number.isFinite(p.temp)) b.temperature = Math.max(0, Math.min(2, p.temp))
  if (p.ttsMode === 'multi' && dialogueOK(p.model)) {
    b.speakers = [
      { speaker_id: 'Speaker 1', voice_name: voiceFix(p.model, p.spk1, 'Alnilam') || 'Alnilam' },
      { speaker_id: 'Speaker 2', voice_name: voiceFix(p.model, p.spk2, 'Veda') || 'Veda' },
    ]
    b.dialogue_turns = parseTurns(say)
    if (p.filler) b.filler_words = true
  } else {
    b.prompt = say
    b.voice = voiceFix(p.model, p.voice, 'Fola') || 'Fola'
    if (p.ttsStyle.trim()) b.style = p.ttsStyle.trim()
  }
  return b
}
export function audioProblem(p: AudioParams, prompt: string): string | null {
  const text = String(prompt || '').trim()
  if (isMusic(p.model)) {
    if (p.sunoMode === 'custom') {
      if (!p.title.trim()) return '自定义写歌要填歌名（在参数里）'
      if (!p.style.trim() && !text) return '自定义写歌：音乐风格和歌词至少填一项'
      if (p.title.length > 80) return '歌名最多 80 字'
      if (text.length > 5000) return '歌词最多 5000 字'
    } else {
      if (!text && !p.style.trim()) return '先写一句歌曲描述（例如：一首关于夏天海边的轻快流行歌）'
      if (text.length > 3000) return '歌曲描述最多 3000 字'
    }
    if (p.style.length > 1000 || p.neg.length > 1000) return '风格最多 1000 字'
    return null
  }
  if (p.ttsMode === 'multi' && dialogueOK(p.model)) return parseTurns(text).length ? null : '两人对话：每行写一句，开头写「A：」或「B：」'
  return text ? null : '先写要念的文字'
}
export function audioPriceText(m: AudioModel): string {
  if (m.priceNote) return m.priceNote
  if (audioPerMinute(m)) return `按实际朗读时长计费，约 ${cost(m.price, m)}/分钟`
  const t = tracksText(m)
  return `${cost(m.price, m)} / 次${t ? '（' + t + '）' : ''}`
}
export function audioCost(m: AudioModel, text: string): number {
  return audioPerMinute(m) ? speechEstimate(m, text) : m.price
}
export function speechEstimate(m: AudioModel, text: string): number {
  const secs = Math.max(1, ttsToApi(text).replace(/<[^>]*>/g, '').length / 4)
  return (m.price * secs) / 60
}
