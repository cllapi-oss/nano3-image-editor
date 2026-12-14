
export interface Box {
  x: number
  y: number
  w: number
  h: number
}
export interface Obj {
  label: string
  box: Box
}
export interface Region extends Obj {
  id: string
  from?: string
}
export type CardKind = 'edit' | 'color' | 'remove' | 'move' | 'text'
export interface CardRef {
  asset: string
  name: string
  url?: string
}
export interface Card {
  id: string
  rid: string
  kind: CardKind
  text?: string
  hex?: string
  ref?: CardRef
  to?: Box
  rot?: number
}

export const MAX_OBJS = 12
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const areaOf = (b: Box) => b.w * b.h

function grabJson(text: string): unknown {
  let t = String(text || '').trim()
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t)
  if (fence) t = fence[1].trim()
  const tryParse = (s: string): unknown => {
    try {
      return JSON.parse(s)
    } catch {
      try {
        return JSON.parse(s.replace(/,\s*([\]}])/g, '$1'))
      } catch {
        return undefined
      }
    }
  }
  const whole = tryParse(t)
  if (whole !== undefined) return whole
  const a = t.indexOf('[')
  const b = t.lastIndexOf(']')
  if (a >= 0 && b > a) {
    const arr = tryParse(t.slice(a, b + 1))
    if (arr !== undefined) return arr
  }
  const out: unknown[] = []
  for (const m of t.matchAll(/\{[^{}]*\}/g)) {
    const o = tryParse(m[0])
    if (o) out.push(o)
  }
  return out
}

function toList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v
  if (v && typeof v === 'object') {
    for (const k of ['objects', 'items', 'result', 'results', 'data', 'boxes']) {
      const x = (v as Record<string, unknown>)[k]
      if (Array.isArray(x)) return x
    }
  }
  return []
}

function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  const u = areaOf(a) + areaOf(b) - i
  return u > 0 ? i / u : 0
}

export const TEXT_PREFIX = '文字：'
export function isTextLabel(label: string): boolean {
  return String(label || '').startsWith(TEXT_PREFIX)
}
export function textOf(label: string): string {
  return isTextLabel(label) ? label.slice(TEXT_PREFIX.length).trim() : ''
}
function normLabel(raw: string): string {
  const t = raw.trim()
  const m = /^文字\s*[：:\-－]\s*(.+)$/.exec(t)
  if (m) return TEXT_PREFIX + [...m[1].trim()].slice(0, 20).join('')
  return t.slice(0, 16)
}

export function parseObjects(text: string): Obj[] {
  const list = toList(grabJson(text))
  const got: Obj[] = []
  for (const it of list) {
    if (!it || typeof it !== 'object') continue
    const o = it as Record<string, unknown>
    const label = normLabel(String(o.label ?? o.name ?? o.object ?? ''))
    let raw = (o.box_2d ?? o.box ?? o.bbox ?? o.bounding_box) as unknown
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const r = raw as Record<string, unknown>
      raw = 'ymin' in r ? [r.ymin, r.xmin, r.ymax, r.xmax] : 'y1' in r ? [r.y1, r.x1, r.y2, r.x2] : null
    }
    if (!label || !Array.isArray(raw) || raw.length !== 4) continue
    let v = raw.map((x) => Number(x))
    if (v.some((x) => !Number.isFinite(x))) continue
    if (v.every((x) => x >= 0 && x <= 1.0001) && v.some((x) => x > 0)) v = v.map((x) => x * 1000)
    let [ymin, xmin, ymax, xmax] = v.map((x) => Math.max(0, Math.min(1000, x)))
    if (ymin > ymax) [ymin, ymax] = [ymax, ymin]
    if (xmin > xmax) [xmin, xmax] = [xmax, xmin]
    const box = { x: xmin / 1000, y: ymin / 1000, w: (xmax - xmin) / 1000, h: (ymax - ymin) / 1000 }
    if (box.w < 0.015 || box.h < 0.015 || areaOf(box) < 0.0005) continue
    if (areaOf(box) > 0.985) continue
    if (got.some((g) => iou(g.box, box) > 0.9)) continue
    got.push({ label, box })
  }
  got.sort((a, b) => areaOf(b.box) - areaOf(a.box))
  return got.slice(0, MAX_OBJS)
}

export function parseObjectsStrict(text: string): Obj[] | null {
  const v = grabJson(text)
  const list = toList(v)
  if (!list.length && !(Array.isArray(v) && /\[\s*\]/.test(String(text)))) return null
  return parseObjects(text)
}

export type SavedObj = { l: string; b: [number, number, number, number] }
export function packObjs(list: Obj[]): SavedObj[] {
  return list.map((o) => ({ l: o.label, b: [Math.round(o.box.x * 1000), Math.round(o.box.y * 1000), Math.round(o.box.w * 1000), Math.round(o.box.h * 1000)] }))
}
export function unpackObjs(list: SavedObj[] | undefined): Obj[] {
  if (!Array.isArray(list)) return []
  return list
    .filter((o) => o && typeof o.l === 'string' && Array.isArray(o.b) && o.b.length === 4)
    .map((o) => ({ label: o.l, box: { x: o.b[0] / 1000, y: o.b[1] / 1000, w: o.b[2] / 1000, h: o.b[3] / 1000 } }))
}

export function hitTest<T extends { box: Box }>(list: T[], px: number, py: number): T | null {
  let best: T | null = null
  for (const r of list) {
    const b = r.box
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h && (!best || areaOf(b) < areaOf(best.box))) best = r
  }
  return best
}

export function boxFrom(x0: number, y0: number, x1: number, y1: number): Box {
  const a = clamp01(Math.min(x0, x1))
  const b = clamp01(Math.min(y0, y1))
  return { x: a, y: b, w: clamp01(Math.max(x0, x1)) - a, h: clamp01(Math.max(y0, y1)) - b }
}
export type Grip = 'nw' | 'ne' | 'sw' | 'se' | 'move'
export function scaleBox(b: Box, g: 'nw' | 'ne' | 'sw' | 'se', dx: number, dy: number): Box {
  const ar = b.h / Math.max(1e-6, b.w)
  const sx = (g === 'se' || g === 'ne' ? dx : -dx) * 2
  const sy = ((g === 'se' || g === 'sw' ? dy : -dy) * 2) / Math.max(1e-6, ar)
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const room = Math.min(cx, 1 - cx, (Math.min(cy, 1 - cy)) / Math.max(1e-6, ar)) * 2
  const w = Math.max(0.03, Math.min(room, b.w + (Math.abs(sx) > Math.abs(sy) ? sx : sy)))
  const h = w * ar
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}
export function boxCorners(b: Box, rot: number, W: number, H: number): [number, number][] {
  const cx = (b.x + b.w / 2) * W
  const cy = (b.y + b.h / 2) * H
  const a = (rot * Math.PI) / 180
  const c = Math.cos(a), s = Math.sin(a)
  const hw = (b.w * W) / 2, hh = (b.h * H) / 2
  return ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const).map(([px, py]) => [cx + px * c - py * s, cy + px * s + py * c] as [number, number])
}
export const MIN_SIDE = 0.02
export function dragBox(b: Box, g: Grip, dx: number, dy: number): Box {
  if (g === 'move') {
    return { ...b, x: Math.max(0, Math.min(1 - b.w, b.x + dx)), y: Math.max(0, Math.min(1 - b.h, b.y + dy)) }
  }
  let x1 = b.x
  let y1 = b.y
  let x2 = b.x + b.w
  let y2 = b.y + b.h
  if (g === 'nw' || g === 'sw') x1 = Math.min(x2 - MIN_SIDE, clamp01(x1 + dx))
  else x2 = Math.max(x1 + MIN_SIDE, clamp01(x2 + dx))
  if (g === 'nw' || g === 'ne') y1 = Math.min(y2 - MIN_SIDE, clamp01(y1 + dy))
  else y2 = Math.max(y1 + MIN_SIDE, clamp01(y2 + dy))
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

export function normHex(s: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s || '').trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return '#' + h.toUpperCase()
}
export function hexToRgb(hex: string): [number, number, number] {
  const h = normHex(hex) || '#000000'
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
}
export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()
}
export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1))
  }
  return rgbToHex(f(5) * 255, f(3) * 255, f(1) * 255)
}
export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r, g, b] = hexToRgb(hex).map((x) => x / 255)
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const d = mx - mn
  let h = 0
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6
    else if (mx === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h, s: mx ? d / mx : 0, v: mx }
}
export function colorName(hex: string): string {
  const [r, g, b] = hexToRgb(hex).map((x) => x / 255)
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  const { h } = hexToHsv(hex)
  if (s < 0.12 || d < 0.06) {
    if (l < 0.12) return '黑色'
    if (l < 0.35) return '深灰色'
    if (l < 0.65) return '灰色'
    if (l < 0.9) return '浅灰色'
    return '白色'
  }
  let base: string
  if (h >= 15 && h < 45 && l < 0.42) base = '棕色'
  else if (h < 15 || h >= 345) base = '红色'
  else if (h < 40) base = '橙色'
  else if (h < 66) base = '黄色'
  else if (h < 160) base = '绿色'
  else if (h < 200) base = '青色'
  else if (h < 255) base = '蓝色'
  else if (h < 290) base = '紫色'
  else base = l > 0.6 ? '粉色' : '玫红色'
  if (base === '棕色') return base
  if (l < 0.28) return '深' + base
  if (l > 0.78) return '浅' + base
  return base
}

export function mainColor(px: ArrayLike<number>): [number, number, number] {
  let wr = 0
  let wg = 0
  let wb = 0
  let ws = 0
  let ar = 0
  let ag = 0
  let ab = 0
  let n = 0
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    const r = px[i]
    const g = px[i + 1]
    const b = px[i + 2]
    ar += r
    ag += g
    ab += b
    n++
    const mx = Math.max(r, g, b)
    const mn = Math.min(r, g, b)
    const sat = mx ? (mx - mn) / mx : 0
    const w = sat * sat * (mx / 255)
    wr += r * w
    wg += g * w
    wb += b * w
    ws += w
  }
  if (!n) return [38, 38, 38]
  if (ws / n < 0.02) return [ar / n, ag / n, ab / n].map(Math.round) as [number, number, number]
  return [wr / ws, wg / ws, wb / ws].map(Math.round) as [number, number, number]
}
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h /= 6
  if (h < 0) h += 1
  return [h, s, l]
}
export function hslToHex(h: number, s: number, l: number): string {
  return hsvToHex(h * 360, ...hslToHsv(s, l))
}
function hslToHsv(s: number, l: number): [number, number] {
  const v = l + s * Math.min(l, 1 - l)
  return [v ? 2 * (1 - l / v) : 0, v]
}
export function bgRamp(top: [number, number, number], bottom?: [number, number, number]): { top: string; bottom: string } {
  const b = bottom || top
  const [ht, st] = rgbToHsl(...top)
  const [hb, sb] = rgbToHsl(...b)
  const colorOnTop = st > sb
  const [hc, sc] = colorOnTop ? [ht, st] : [hb, sb]
  const [hn, sn] = colorOnTop ? [hb, sb] : [ht, st]
  const vivid = hslToHex(hc, Math.min(0.42, sc * 0.7), 0.27)
  const dark = hslToHex(hn, Math.min(sn, 0.05), 0.215)
  return colorOnTop ? { top: vivid, bottom: dark } : { top: dark, bottom: vivid }
}
export function bgTone(rgb: [number, number, number]): string {
  const [r, g, b] = rgb
  const mx = Math.max(r, g, b, 1)
  const k = Math.min(1, 150 / mx)
  return rgbToHex(r * k, g * k, b * k)
}

export function numberRegions(cards: Card[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const c of cards) if (!m.has(c.rid)) m.set(c.rid, m.size + 1)
  return m
}
const pct = (v: number) => Math.round(clamp01(v) * 100)
export function whereText(b: Box): string {
  return `大约在画面横向 ${pct(b.x)}%–${pct(b.x + b.w)}%、纵向 ${pct(b.y)}%–${pct(b.y + b.h)}%`
}
export function cardText(c: Card, label: string): string {
  if (c.kind === 'remove') return `移除"${label}"`
  if (c.kind === 'color') return c.hex || ''
  if (c.kind === 'move') return c.text || '移动'
  if (c.kind === 'text') return `改成 ${(c.text || '').trim()}`
  return (c.text || '').trim()
}

export function moveKinds(from: Box, to: Box, rot = 0): { moved: boolean; k: number; rot: number } {
  const moved = Math.hypot(to.x + to.w / 2 - (from.x + from.w / 2), to.y + to.h / 2 - (from.y + from.h / 2)) > 0.01
  const k0 = to.w / Math.max(1e-6, from.w)
  return { moved, k: Math.abs(k0 - 1) > 0.03 ? k0 : 1, rot: Math.abs(rot) >= 2 ? Math.round(rot) : 0 }
}
export function moveVerbs(from: Box, to: Box, rot = 0): string {
  const m = moveKinds(from, to, rot)
  return [m.moved && '移动', m.k !== 1 && '缩放', m.rot && '旋转'].filter(Boolean).join(' / ')
}
function moveTodo(from: Box, to: Box, rot: number): string {
  const m = moveKinds(from, to, rot)
  const parts: string[] = []
  if (m.moved) parts.push(`把它从现在的位置移到${whereText(to)}（图 2 里同色虚线框、箭头指向的地方）`)
  if (m.k !== 1) parts.push(`把它${m.k > 1 ? '放大' : '缩小'}到原来的约 ${String(Math.round(m.k * 100) / 100)} 倍`)
  if (m.rot) parts.push(`把它${m.rot > 0 ? '顺时针' : '逆时针'}旋转约 ${Math.abs(m.rot)} 度`)
  const keep = [m.k === 1 && '大小', '样子', !m.rot && '朝向'].filter(Boolean).join('、')
  return `${parts.join('，')}，${keep}都不变；原来露出来的地方按周围的环境自然补全，不留痕迹`
}

export interface PromptPlan {
  prompt: string
  annot: boolean
  refAssets: string[]
}
export const LIGHT_RE = /光线|灯光|打光|光影|阳光|日光|月光|逆光|侧光|顶光|自然光|暖光|冷光|柔光|亮度|调亮|调暗|变亮|变暗|提亮|压暗|更亮|更暗|阴影|影子|氛围|色调|调色|滤镜|傍晚|黄昏|夕阳|日落|日出|清晨|早晨|夜晚|夜景|晚上|白天|阴天|晴天|雨天|下雨|下雪|雪景|雾|季节|春天|夏天|秋天|冬天|暖色调|冷色调|关灯|开灯/
function keepText(wholeT: string, lead: string, expand = false): string {
  const light = !!wholeT && LIGHT_RE.test(wholeT)
  if (expand) return lead + (light ? '人物的长相和姿势、物体的形状都保持和图 1 一样，光线和色调按整体要求明显改变' : '人物的长相和姿势、光线、原画面里的其它部分都保持和图 1 完全一样')
  return lead + (light ? '人物的长相和姿势、构图、物体的形状和位置都保持和图 1 一样，光线和色调按整体要求明显改变' : '人物的长相和姿势、构图、光线、画面其它部分都保持和图 1 完全一样')
}
export function expandText(ratio: string): string {
  return `把画面扩展到 ${ratio} 的比例：原画面的内容、人物和文字都保持不变、不要裁掉，按原来的场景自然补全四周新增的部分`
}
function aspectText(ratio: string): string {
  return ratio ? `输出 ${ratio} 的宽高比，不要加任何文字或水印。` : '输出与图 1 相同的宽高比，不要加任何文字或水印。'
}
export function buildPrompt(cards: Card[], regions: Region[], whole: string, ratio = ''): PromptPlan {
  const nums = numberRegions(cards)
  const NL = '\n'
  const wholeT = whole.trim()
  const ex = ratio ? expandText(ratio) + '。' : ''
  const used = cards.filter((c) => regions.some((r) => r.id === c.rid) && (c.kind === 'text' ? !!(c.text || '').trim() : c.kind !== 'edit' || (c.text || '').trim() || c.ref))
  if (!used.length && wholeT && LIGHT_RE.test(wholeT)) {
    return { prompt: `${wholeT}（图中的物体、人物${ratio ? '' : '和构图'}不变）。${ex}${aspectText(ratio)}`, annot: false, refAssets: [] }
  }
  if (!used.length && !wholeT && ratio) {
    return { prompt: `请在图 1 的基础上${ex}${NL}${keepText('', '', true)}；${aspectText(ratio)}`, annot: false, refAssets: [] }
  }
  if (!used.length) {
    return {
      prompt: `请在图 1 的基础上修改：${wholeT}${NL}${ex ? ex + NL : ''}${keepText(wholeT, '除了上面要求改动的地方，', !!ratio)}；${aspectText(ratio)}`,
      annot: false,
      refAssets: [],
    }
  }
  const refAssets: string[] = []
  const lines: string[] = []
  const order = [...nums.entries()].sort((a, b) => a[1] - b[1])
  for (const [rid, n] of order) {
    const r = regions.find((x) => x.id === rid)
    if (!r) continue
    const mine = used.filter((c) => c.rid === rid)
    if (!mine.length) continue
    const todo: string[] = []
    for (const c of mine) {
      if (c.kind === 'remove') todo.push('把它从画面中去掉，按周围的环境自然补全被遮住的部分，不留痕迹')
      else if (c.kind === 'move' && c.to) todo.push(moveTodo(r.box, c.to, c.rot || 0))
      else if (c.kind === 'text') todo.push(`把这里的文字改成「${(c.text || '').trim()}」，一字不差（大小写、标点都照写），不要多字少字；` + (c.hex ? `文字颜色改成 ${c.hex}（${colorName(c.hex)}），字体、字号、排版保持不变` : '字体、字号、颜色、排版保持不变') + '，排版方向和透视也和原来的文字一致，像原本印上去的一样；文字以外的地方不变')
      else if (c.kind === 'color') todo.push(`把它的颜色改成 ${c.hex}（${colorName(c.hex || '#000000')}），形状、材质、纹理细节和光影保持不变`)
      else {
        let t = (c.text || '').trim()
        if (c.ref) {
          refAssets.push(c.ref.asset)
          t = (t ? t + '；' : '') + `参考图 ${0}`
        }
        if (t) todo.push(t)
      }
    }
    lines.push(`${n}. 区域 ${n}（${r.label}，${whereText(r.box)}）：${todo.join('；')}`)
  }
  let k = 0
  const body = lines.map((l) => l.replace(/参考图 0/g, () => `参考图见图 ${3 + k++}，按这张图的样子来`)).join(NL)
  const moving = used.some((c) => c.kind === 'move' && c.to)
  const head = '请在图 1 的基础上做局部修改。图 2 是标注图：在图 1 上画了带编号的彩色方框' + (moving ? '（要移动的东西另画了同色虚线框和箭头，表示移到哪里）' : '') + '，只用来告诉你要改的位置，输出的图里绝对不要出现任何方框、编号、箭头或标注。'
  const refHead = refAssets.length ? NL + `图 3${refAssets.length > 1 ? `～图 ${2 + refAssets.length}` : ''} 是参考图，按下面写明的地方使用。` : ''
  const tail = [
    wholeT ? '另外，整张图的要求（要在整张图上明显体现出来）：' + wholeT : '',
    ratio ? '另外，' + ex : '',
    keepText(wholeT, '除了以上区域' + (wholeT ? '和整体要求' : '') + (ratio ? '和扩展出来的部分' : '') + '，', !!ratio) + '；' + aspectText(ratio),
  ].filter(Boolean)
  return { prompt: [head + refHead, '需要修改的地方：', body, ...tail].join(NL), annot: true, refAssets }
}

export const ANNOT_COLORS = ['#FF2D55', '#00C853', '#2979FF', '#FFAB00', '#AA00FF', '#00B8D4', '#FF6D00', '#C51162', '#64DD17', '#304FFE', '#FFD600', '#DD2C00']
export interface AnnotItem {
  n: number
  color: string
  x: number
  y: number
  w: number
  h: number
  lw: number
  cx: number
  cy: number
  r: number
}
export function annotLayout(regions: Region[], nums: Map<string, number>, W: number, H: number): AnnotItem[] {
  const s = Math.min(W, H)
  const lw = Math.max(3, Math.round(s * 0.006))
  const r = Math.max(12, Math.round(s * 0.028))
  const out: AnnotItem[] = []
  for (const [rid, n] of [...nums.entries()].sort((a, b) => a[1] - b[1])) {
    const g = regions.find((x) => x.id === rid)
    if (!g) continue
    const x = Math.round(g.box.x * W)
    const y = Math.round(g.box.y * H)
    const w = Math.max(1, Math.round(g.box.w * W))
    const h = Math.max(1, Math.round(g.box.h * H))
    const cx = Math.max(r, Math.min(W - r, x + r + lw))
    const cy = Math.max(r, Math.min(H - r, y + r + lw))
    out.push({ n, color: ANNOT_COLORS[(n - 1) % ANNOT_COLORS.length], x, y, w, h, lw, cx, cy, r })
  }
  return out
}
export interface AnnotMove {
  color: string
  lw: number
  fx: number
  fy: number
  x: number
  y: number
  w: number
  h: number
}
export function annotMoves(cards: Card[], regions: Region[], nums: Map<string, number>, W: number, H: number): AnnotMove[] {
  const lw = Math.max(3, Math.round(Math.min(W, H) * 0.006))
  const out: AnnotMove[] = []
  for (const c of cards) {
    if (c.kind !== 'move' || !c.to) continue
    const r = regions.find((x) => x.id === c.rid)
    const n = nums.get(c.rid)
    if (!r || !n) continue
    out.push({ color: ANNOT_COLORS[(n - 1) % ANNOT_COLORS.length], lw, fx: Math.round((r.box.x + r.box.w / 2) * W), fy: Math.round((r.box.y + r.box.h / 2) * H), x: Math.round(c.to.x * W), y: Math.round(c.to.y * H), w: Math.max(1, Math.round(c.to.w * W)), h: Math.max(1, Math.round(c.to.h * H)) })
  }
  return out
}
export function annotSize(w: number, h: number, max = 1536): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

export function padRect(b: Box, W: number, H: number, pad = 0.08): { x: number; y: number; w: number; h: number } {
  const px = b.w * pad
  const py = b.h * pad
  const x1 = clamp01(b.x - px)
  const y1 = clamp01(b.y - py)
  const x2 = clamp01(b.x + b.w + px)
  const y2 = clamp01(b.y + b.h + py)
  return { x: Math.round(x1 * W), y: Math.round(y1 * H), w: Math.max(1, Math.round((x2 - x1) * W)), h: Math.max(1, Math.round((y2 - y1) * H)) }
}

export function fakeProgress(elapsedMs: number, expectMs: number): number {
  if (elapsedMs <= 0) return 1
  const t = elapsedMs / Math.max(1000, expectMs)
  const p = 95 * (1 - Math.exp(-2.3 * t))
  return Math.max(1, Math.min(95, Math.round(p)))
}

export type EscState = { pop: boolean; sel: boolean; armed: boolean }
export type EscAct = 'closePop' | 'deselect' | 'arm' | 'exit'
export function escStep(s: EscState): EscAct {
  if (s.pop) return 'closePop'
  if (s.sel) return 'deselect'
  return s.armed ? 'exit' : 'arm'
}
