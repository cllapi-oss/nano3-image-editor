import { create } from 'zustand'
import { host } from '../host'
import { newId } from '../host/runtime'
import { useSession } from '../app/session'
import { toast } from '../app/toast'
import { AUTO, LAYER_DEFAULT, type Expand, autoOK, bgNow, cost, fixImageParams, imageTotal, maxRefOf, nearRatio, nearTier, ratioOff, ratiosOf, type ImageModel } from '../lib/rules'
import type { ErrPair } from '../lib/errors'
import * as core from '../doc/core'
import { cropAsset } from '../doc/media'
import { confirmCancel, submitImages } from '../doc/runner'
import { expandBad, expandOut, outpaintBlock, toolModel, toolPrice } from '../doc/imgtool'
import { addNodesUndoable, mutate, useBoard } from '../doc/store'
import type { BoardNode, GenSnapshot } from '../doc/types'
import { detectObjects } from './detect'
import { drawAnnotation, renderAdjusted } from './draw'
import { ADJ0, cropMode, isPlain, type Adjust } from './adjust'
import { EDITOR_NAME } from './name'
import { featherOf, INPAINT_HEAD, INPAINT_RATIOS, planCrop, toCropBox, toCropPx } from './inpaint'
import { buildPrompt, escStep, isTextLabel, moveKinds, moveVerbs, numberRegions, packObjs, unpackObjs, type Box, type Card, type CardRef, type Obj, type Region } from './logic'

export type Tool = 'select' | 'box' | 'crop' | 'adjust'
export type Tab = 'edit' | 'extract' | 'color' | 'move' | 'text'
export interface Job {
  id: string
  pid: string
  label: string
  kind: ExtractKind
  state: 'run' | 'done' | 'fail'
  node?: string
  t: number
}
export interface Gen {
  pid: string
  base: string
  t0: number
  expect: number
  keep?: boolean
}
type Det = 'loading' | 'fail' | Obj[]

export interface EditState {
  open: { root: string } | null
  cur: string
  view: 'cur' | 'gen'
  tool: Tool
  regions: Region[]
  sel: string | null
  pop: boolean
  tab: Tab
  editing: string | null
  cards: Card[]
  whole: string
  model: string
  size: string
  gen: Gen | null
  genErr: ErrPair | null
  jobs: Job[]
  det: Record<string, Det>
  flash: number
  armed: number
  hint: string
  crop: Box | null
  moveTo: (Box & { r?: number }) | null
  adj: Adjust | null
  ratio: string
  inpaint: boolean
}

const init = (): Omit<EditState, 'model' | 'size' | 'inpaint'> => ({
  open: null,
  cur: '',
  view: 'cur',
  tool: 'select',
  regions: [],
  sel: null,
  pop: false,
  tab: 'edit',
  editing: null,
  cards: [],
  whole: '',
  gen: null,
  genErr: null,
  jobs: [],
  det: {},
  flash: 0,
  armed: 0,
  hint: '',
  crop: null,
  moveTo: null,
  adj: null,
  ratio: '',
})
const SET_KEY = 'nano3-editor-edit-v1'
function readSet(): { model: string; size: string } {
  try {
    const j = JSON.parse(localStorage.getItem(SET_KEY) || '{}')
    return { model: typeof j.model === 'string' ? j.model : '', size: typeof j.size === 'string' ? j.size : '2K' }
  } catch {
    return { model: '', size: '2K' }
  }
}
const INPAINT_KEY = 'nano3-editor-inpaint'
function readInpaint(): boolean {
  try {
    return localStorage.getItem(INPAINT_KEY) === '1'
  } catch {
    return false
  }
}
export const useEdit = create<EditState>(() => ({ ...init(), ...readSet(), inpaint: readInpaint(), det: {} }))
const S = () => useEdit.getState()
const set = (p: Partial<EditState>) => useEdit.setState(p)
const nodeOf = (id: string) => useBoard.getState().nodes.find((n) => n.id === id && !n.hidden)

export const EDIT_MODEL_KEYS = ['Nano-Banana-3', 'Nano-Banana-3-官转']
export function editModels(): ImageModel[] {
  const list = (useSession.getState().catalog?.image || []).filter((m) => !m.layers && maxRefOf(m) >= 2)
  return EDIT_MODEL_KEYS.flatMap((k) => list.filter((m) => nbKey(m.name).toLowerCase() === k.toLowerCase()))
}
export const DEFAULT_MODEL = 'Nano-Banana-3'
export const nbKey = (name: string): string => name.replace(/[\s_]+/g, '-')
export function curModel(): ImageModel | undefined {
  const list = editModels()
  const want = S().model
  return list.find((m) => m.name === want) || list.find((m) => nbKey(m.name) === DEFAULT_MODEL) || list.find((m) => /^Nano-Banana-3/i.test(nbKey(m.name))) || list[0]
}
export function sizesOf(m: ImageModel | undefined): string[] {
  return (m?.tiers || []).filter((t) => t !== '8K' && t.toLowerCase() !== 'auto')
}
export function curSize(m = curModel()): string {
  const list = sizesOf(m)
  if (!list.length) return '1K'
  return nearTier(list, S().size || '2K')
}
export function setModel(name: string): void {
  set({ model: name })
  saveSet()
}
export function setSize(size: string): void {
  set({ size })
  saveSet()
}
export function setInpaint(on: boolean): void {
  set({ inpaint: !!on, genErr: null })
  try {
    localStorage.setItem(INPAINT_KEY, on ? '1' : '0')
  } catch {
  }
}
export function inpaintWhy(st = S(), want = curRatio()): string {
  const used = st.cards.filter((c) => st.regions.some((r) => r.id === c.rid))
  if (!used.length) return 'none'
  if (used.some((c) => c.kind === 'move' && c.to)) return '移动 / 缩放 / 旋转要动到框外，这次按整张重绘'
  if (st.whole.trim()) return '写了整张图的要求，这次按整张重绘'
  if (want) return '扩展比例要改整张图，这次按整张重绘'
  return ''
}
function saveSet(): void {
  try {
    localStorage.setItem(SET_KEY, JSON.stringify({ model: S().model, size: S().size }))
  } catch {
  }
}
export function refCount(cards = S().cards, regions = S().regions, whole = S().whole): number {
  const p = buildPrompt(cards, regions, whole)
  return 1 + (p.annot ? 1 : 0) + p.refAssets.length
}
export function ratioFor(m: ImageModel, n: Pick<BoardNode, 'natW' | 'natH'>, size: string, refs: number): string {
  if (autoOK(m.name, refs)) return AUTO
  return nearRatio(m.name, `${n.natW || 1}:${n.natH || 1}`, size)
}
export const EXPAND_RATIOS = ['8:1', '4:1', '21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16', '1:4', '1:8']
export function ratioChoices(m = curModel(), size = curSize(m)): string[] {
  if (!m) return []
  const ok = ratiosOf(m.name)
  return EXPAND_RATIOS.filter((r) => ok.includes(r) && !ratioOff(m.name, r, size))
}
export function curRatio(m = curModel(), size = curSize(m)): string {
  const r = S().ratio
  return r && ratioChoices(m, size).includes(r) ? r : ''
}
export function setRatio(r: string): void {
  set({ ratio: EXPAND_RATIOS.includes(r) ? r : '', genErr: null })
}
export function priceNow(m = curModel(), size = curSize(m)): { v: number; text: string } {
  if (!m) return { v: 0, text: '' }
  const n = nodeOf(S().cur)
  const refs = refCount()
  const ratio = curRatio(m, size) || (n ? ratioFor(m, n, size, refs) : '1:1')
  const v = imageTotal(m, { model: m.name, size, ratio, count: 1 }, refs)
  return { v, text: cost(v, m) }
}
export function expectMs(size: string): number {
  return size === '4K' ? 45_000 : size === '2K' ? 30_000 : 25_000
}

export function rootOf(n: BoardNode): string {
  const r = n.snap?.edit?.root || n.er
  return r && nodeOf(r) ? r : n.id
}
export function versionsOf(root: string, nodes = useBoard.getState().nodes): BoardNode[] {
  return nodes.filter((n) => !n.hidden && n.kind === 'image' && n.asset && (n.id === root || n.snap?.edit?.root === root || n.er === root)).sort((a, b) => (a.id === root ? -1 : b.id === root ? 1 : a.createdAt - b.createdAt))
}
export function canEdit(n: BoardNode | undefined): boolean {
  return !!n && n.kind === 'image' && !!n.asset && !n.hidden
}
export function openEdit(id: string): void {
  const n = nodeOf(id)
  if (!canEdit(n)) return toast(`这张不能用${EDITOR_NAME}`)
  if (!useSession.getState().catalog) return toast('模型和价格还在加载，稍等一下')
  const keep = S()
  const root = rootOf(n!)
  const sameGen = keep.gen && versionsOf(root).some((v) => v.id === keep.gen!.base) ? keep.gen : null
  useEdit.setState({ ...init(), det: keep.det, jobs: keep.jobs, gen: sameGen, open: { root }, cur: n!.id, view: 'cur', model: keep.model, size: keep.size })
  void ensureDetect(n!.id)
}
export function closeEdit(): void {
  for (const ac of detStop.values()) ac.abort()
  detStop.clear()
  set({ open: null, pop: false, sel: null, hint: '', crop: null, moveTo: null, adj: null, tool: 'select' })
}

let hintTimer: ReturnType<typeof setTimeout> | null = null
function showHint(t: string, ms = 0): void {
  if (hintTimer) clearTimeout(hintTimer)
  hintTimer = null
  set({ hint: t })
  if (ms)
    hintTimer = setTimeout(() => {
      if (S().hint === t) set({ hint: '' })
    }, ms)
}
const inflight = new Map<string, Promise<void>>()
const detStop = new Map<string, AbortController>()
const detAsset = new Map<string, string>()
export function ensureDetect(id: string): Promise<void> {
  const cur = nodeOf(id)
  if (cur && detAsset.has(id) && detAsset.get(id) !== cur.asset) {
    const { [id]: _drop, ...rest } = S().det
    void _drop
    set({ det: rest })
    detAsset.delete(id)
  }
  const d = S().det[id]
  if (d) {
    if (d === 'loading' && S().cur === id) showHint('正在识别画面里的物体')
    return inflight.get(id) || Promise.resolve()
  }
  const n = nodeOf(id)
  if (!n) return Promise.resolve()
  detAsset.set(id, n.asset)
  if (n.det) {
    set({ det: { ...S().det, [id]: n.det.length ? unpackObjs(n.det) : 'fail' } })
    return Promise.resolve()
  }
  set({ det: { ...S().det, [id]: 'loading' } })
  if (S().cur === id) showHint('正在识别画面里的物体')
  let p: Promise<void> | undefined = undefined
  p = (async () => {
    const blob = await host.loadImage(n.asset).catch(() => null)
    const ac = new AbortController()
    detStop.set(id, ac)
    const got = blob ? await detectObjects(blob, ac.signal, (_m, i) => i > 0 && S().cur === id && S().open && showHint('换个方式再认一次…')) : null
    if (detStop.get(id) === ac) detStop.delete(id)
    if (inflight.get(id) === p) inflight.delete(id)
    if (detAsset.get(id) !== n.asset || S().det[id] !== 'loading') return
    if (ac.signal.aborted) {
      const { [id]: _x, ...rest } = S().det
      void _x
      set({ det: rest })
      return
    }
    if (!got || !got.length) {
      set({ det: { ...S().det, [id]: 'fail' } })
      if (S().cur === id && S().open) showHint('没认出物体，可以自己拖框', 6000)
      else if (/再认/.test(S().hint)) showHint('', 0)
      if (got) mutate((s) => ({ nodes: s.nodes.map((x) => (x.id === id && x.asset === n.asset ? { ...x, det: [] } : x)) }), false)
      return
    }
    set({ det: { ...S().det, [id]: got }, flash: S().cur === id ? Date.now() : S().flash })
    if (S().cur === id || /再认/.test(S().hint)) showHint('', 0)
    mutate((s) => ({ nodes: s.nodes.map((x) => (x.id === id && x.asset === n.asset ? { ...x, det: packObjs(got) } : x)) }), false)
  })()
  inflight.set(id, p)
  return p
}
export function redetect(id = S().cur): Promise<void> {
  if (S().det[id] === 'loading') return inflight.get(id) || Promise.resolve()
  const { [id]: _drop, ...rest } = S().det
  void _drop
  set({ det: rest })
  detAsset.delete(id)
  mutate((s) => ({ nodes: s.nodes.map((x) => (x.id === id && x.det ? (({ det: _d, ...k }) => (void _d, k))(x) : x)) }), false)
  return ensureDetect(id)
}
export function autoRegions(st = S()): Region[] {
  const d = st.det[st.cur]
  if (!Array.isArray(d)) return []
  return d.map((o, i) => ({ id: `a${i}`, label: o.label, box: o.box })).filter((r) => !st.regions.some((x) => x.from === r.id))
}

export function pickRegion(id: string): void {
  const st = S()
  let rid = id
  if (!st.regions.some((r) => r.id === id)) {
    const a = autoRegions(st).find((r) => r.id === id)
    if (!a) return
    rid = newId('rg')
    set({ regions: [...pruneRegions(st), { id: rid, label: a.label, box: a.box, from: a.id }] })
  } else set({ regions: pruneRegions(st, id) })
  const lab = S().regions.find((r) => r.id === rid)?.label || ''
  set({ sel: rid, pop: true, tab: isTextLabel(lab) ? 'text' : 'edit', editing: null, moveTo: null, armed: 0 })
}
export function addBox(box: Box): void {
  const id = newId('rg')
  set({ regions: [...pruneRegions(S()), { id, label: '所选区域', box }], sel: id, pop: true, tab: 'edit', editing: null, moveTo: null, armed: 0 })
}
export function moveRegion(id: string, box: Box): void {
  set({ regions: S().regions.map((r) => (r.id === id ? { ...r, box } : r)) })
}
function pruneRegions(st: EditState, keep?: string | null): Region[] {
  return st.regions.filter((r) => r.id === keep || st.cards.some((c) => c.rid === r.id))
}
export function deselect(): void {
  const st = S()
  set({ sel: null, pop: false, editing: null, moveTo: null, regions: pruneRegions(st) })
}
export function closePop(): void {
  set({ pop: false, editing: null, moveTo: null })
}
export function dismissPop(): boolean {
  const st = S()
  if (st.sel && !st.cards.some((c) => c.rid === st.sel)) {
    deselect()
    return true
  }
  closePop()
  return false
}
export function setTab(tab: Tab): void {
  const st = S()
  const r = st.regions.find((x) => x.id === st.sel)
  const cur = st.cards.find((c) => c.id === st.editing)
  if (tab === 'move') {
    const mv = st.cards.find((c) => c.rid === st.sel && c.kind === 'move')
    moveTouched = !!mv
    set({ tab, pop: true, editing: mv?.id ?? null, moveTo: r ? mv?.to || nudge(r.box) : null })
    return
  }
  set({ tab, pop: true, moveTo: null, ...(cur?.kind === 'move' ? { editing: null } : {}) })
}
export function nudge(b: Box): Box {
  const dx = b.x + b.w + 0.12 <= 1 ? 0.12 : b.x - 0.12 >= 0 ? -0.12 : 0
  const dy = dx ? 0 : b.y + b.h + 0.12 <= 1 ? 0.12 : -Math.min(0.12, b.y)
  return { ...b, x: b.x + dx, y: b.y + dy }
}
let moveTouched = false
export function beginMove(): (Box & { r?: number }) | null {
  const st = S()
  const r = st.regions.find((x) => x.id === st.sel)
  if (!r) return null
  if (st.gen) return (toast('正在生成新版本，出好后再接着改'), null)
  if (st.tab === 'move' && st.moveTo) return st.moveTo
  const mv = st.cards.find((c) => c.rid === st.sel && c.kind === 'move')
  const to = mv?.to ? { ...mv.to, r: mv.rot || 0 } : { ...r.box, r: 0 }
  moveTouched = !!mv
  set({ tab: 'move', pop: true, editing: mv?.id ?? null, moveTo: to })
  return to
}
export function cancelMove(): void {
  const st = S()
  const lab = st.regions.find((r) => r.id === st.sel)?.label || ''
  set({ tab: isTextLabel(lab) ? 'text' : 'edit', moveTo: null, editing: null })
}
export function setMoveTo(b: Box & { r?: number }): void {
  moveTouched = true
  set({ moveTo: b })
}

function addOrReplace(c: Omit<Card, 'id'>): void {
  const st = S()
  if (st.gen) {
    toast('正在生成新版本，出好后再接着改')
    deselect()
    return
  }
  if (st.editing && st.cards.some((x) => x.id === st.editing)) {
    set({ cards: st.cards.map((x) => (x.id === st.editing ? { ...c, id: x.id } : x)) })
  } else set({ cards: [...st.cards, { ...c, id: newId('cd') }] })
  set({ genErr: null })
  deselect()
}
export function addEditCard(text: string, ref?: CardRef): boolean {
  const st = S()
  if (!st.sel) return false
  const t = text.trim().slice(0, 500)
  if (!t && !ref) return false
  addOrReplace({ rid: st.sel, kind: 'edit', text: t, ...(ref ? { ref } : {}) })
  return true
}
export function addColorCard(hex: string): boolean {
  const st = S()
  if (!st.sel) return false
  addOrReplace({ rid: st.sel, kind: 'color', hex })
  return true
}
export function addTextCard(text: string, hex?: string): boolean {
  const st = S()
  if (!st.sel) return false
  const t = text.trim().slice(0, 200)
  if (!t) return (toast('先写上要改成的文字'), false)
  addOrReplace({ rid: st.sel, kind: 'text', text: t, ...(hex ? { hex } : {}) })
  return true
}
export function addMoveCard(): boolean {
  const st = S()
  const r = st.regions.find((x) => x.id === st.sel)
  const to = st.moveTo
  if (!r || !to) return false
  const verbs = moveVerbs(r.box, to, to.r || 0)
  if (!moveTouched || !verbs) return (toast('拖动框移动位置、拉四角缩放、拖顶上圆点旋转，再点完成'), false)
  const rot = moveKinds(r.box, to, to.r || 0).rot
  addOrReplace({ rid: st.sel!, kind: 'move', to: { x: to.x, y: to.y, w: to.w, h: to.h }, text: verbs, ...(rot ? { rot } : {}) })
  return true
}
export function addRemoveCard(): boolean {
  const st = S()
  if (!st.sel) return false
  addOrReplace({ rid: st.sel, kind: 'remove' })
  return true
}
export function dropCard(id: string): void {
  const st = S()
  const cards = st.cards.filter((c) => c.id !== id)
  const regions = st.regions.filter((r) => r.id === st.sel || cards.some((c) => c.rid === r.id))
  set({ cards, regions, editing: st.editing === id ? null : st.editing })
}
export function editCard(id: string): void {
  const c = S().cards.find((x) => x.id === id)
  if (!c) return
  moveTouched = c.kind === 'move'
  set({ sel: c.rid, pop: true, tab: c.kind === 'color' ? 'color' : c.kind === 'move' ? 'move' : c.kind === 'text' ? 'text' : 'edit', editing: c.kind === 'remove' ? null : id, moveTo: c.kind === 'move' && c.to ? { ...c.to, r: c.rot || 0 } : null, armed: 0 })
}
export function setWhole(t: string): void {
  set({ whole: t.slice(0, 1000) })
}

export function pressEsc(now = Date.now()): boolean {
  const st = S()
  if (st.crop || st.adj) {
    set({ crop: null, adj: null, tool: 'select' })
    return false
  }
  const a = escStep({ pop: st.pop, sel: !!st.sel, armed: now - st.armed < 2500 })
  if (a === 'closePop') {
    dismissPop()
    return false
  }
  if (a === 'deselect') {
    deselect()
    set({ armed: now })
    showHint(`再按一次 Esc 退出${EDITOR_NAME}`, 2500)
    return false
  }
  if (a === 'arm') {
    set({ armed: now })
    showHint(`再按一次 Esc 退出${EDITOR_NAME}`, 2500)
    return false
  }
  return true
}

export function showVersion(id: string): void {
  if (id === S().cur && S().view === 'cur') return
  set({ cur: id, view: 'cur', sel: null, pop: false, editing: null, crop: st0().tool === 'crop' ? FULL : null, adj: st0().adj ? { ...ADJ0 } : null, moveTo: null, regions: S().cards.length ? S().regions : [] })
  void ensureDetect(id)
}
export function showGen(): void {
  if (S().gen) set({ view: 'gen', sel: null, pop: false })
}

let applying = false
let watchOff: (() => void) | null = null
export async function apply(): Promise<boolean> {
  const st = S()
  if (st.gen) return false
  if (applying || expanding) return (toast('正在提交，稍等一下'), false)
  if (st.crop || st.adj) return (toast('先点完裁剪 / 调色的「完成」或「取消」'), false)
  const n = nodeOf(st.cur)
  if (!n || !n.asset) return (toast('这张图不在了'), false)
  const m = curModel()
  if (!m) return (toast('现在没有可以改图的模型'), false)
  const size0 = curSize(m)
  const want = curRatio(m, size0)
  const plan = buildPrompt(st.cards, st.regions, st.whole, want)
  if (!plan.annot && !st.whole.trim() && !want) return (toast('先选一块区域写上要怎么改，或在下面写整张图要怎么改'), false)
  applying = true
  try {
    const size = size0
    let refAssets = [n.asset]
    if (plan.annot) {
      const blob = await host.loadImage(n.asset).catch(() => null)
      if (!blob) return (toast('这张图读不出来，换一张再试'), false)
      const an = await drawAnnotation(blob, st.regions, numberRegions(st.cards), st.cards)
      if (!an) return (toast('标注图没画出来，再试一次'), false)
      const a = await host.saveImage(an)
      refAssets.push(a.id)
    }
    refAssets = refAssets.concat(plan.refAssets)
    const max = maxRefOf(m)
    if (refAssets.length > max) {
      toast(`这个模型最多 ${max} 张图，参考图太多了，去掉几张卡片的参考图再试`)
      return false
    }
    const ratio = want || ratioFor(m, n, size, refAssets.length)
    const fixed = fixImageParams({ model: m.name, size, ratio, count: 1 }, m, refAssets.length).params
    let snap: GenSnapshot = {
      kind: 'image',
      model: m.name,
      prompt: plan.prompt,
      ratio: fixed.ratio,
      size: fixed.size,
      refAssets,
      refNodes: refAssets.map((_, i) => (i === 0 ? n.id : null)),
      edit: { root: S().open?.root || n.id, n: st.cards.length + (st.whole.trim() ? 1 : 0) + (want ? 1 : 0) },
      ed: want && !st.cards.length && !st.whole.trim() ? '扩图' : '改图',
    }
    if (st.inpaint) {
      const why = inpaintWhy(st, want)
      if (why && why !== 'none') toast(why)
      if (!why) {
        const loc = await inpaintSnap(st, n, m, size, snap, plan.refAssets)
        if (typeof loc === 'string') toast(loc)
        else snap = { ...loc, ed: '局部重绘' }
      }
    }
    useBoard.setState({ lastEdited: n.id })
    const ids = await submitImages({ snap, count: 1, model: m, sources: [n.id], anchor: n.id })
    if (!ids.length) return false
    set({ gen: { pid: ids[0], base: n.id, t0: Date.now(), expect: expectMs(fixed.size || size) }, genErr: null, view: 'gen', sel: null, pop: false, editing: null })
    watchGen()
    return true
  } catch (e) {
    toast('没交上去：' + (e instanceof Error ? e.message : '再试一次'))
    return false
  } finally {
    applying = false
  }
}
async function inpaintSnap(st: EditState, n: BoardNode, m: ImageModel, size: string, full: GenSnapshot, cardRefs: string[]): Promise<GenSnapshot | string> {
  const W = n.natW || 0
  const H = n.natH || 0
  const nums = numberRegions(st.cards)
  const regs = st.regions.filter((r) => nums.has(r.id))
  const allowed = INPAINT_RATIOS.filter((r) => ratiosOf(m.name).includes(r) && !ratioOff(m.name, r, size))
  const pc = planCrop(regs.map((r) => r.box), W, H, allowed)
  if (!pc) return '框太大了，这次按整张重绘'
  const cregs = regs.map((r) => ({ ...r, box: toCropBox(r.box, pc.rect, W, H) }))
  const p = buildPrompt(st.cards, cregs, '', '')
  const crop = await cropAsset(n.asset, pc.rect).catch(() => null)
  if (!crop) return '这张图读不出来，这次按整张重绘'
  const an = await drawAnnotation(crop, cregs, nums, st.cards)
  if (!an) return '标注图没画出来，这次按整张重绘'
  const ca = await host.saveImage(crop)
  const aa = await host.saveImage(an)
  const refAssets = [ca.id, aa.id, ...cardRefs]
  const fixed = fixImageParams({ model: m.name, size, ratio: pc.ratio, count: 1 }, m, refAssets.length).params
  if (fixed.ratio !== pc.ratio) return '这个比例出不了，这次按整张重绘'
  return {
    ...full,
    prompt: `${INPAINT_HEAD}\n${p.prompt}`,
    ratio: fixed.ratio,
    size: fixed.size,
    refAssets,
    refNodes: refAssets.map((_, i) => (i === 0 ? n.id : null)),
    inpaint: {
      base: n.asset,
      W,
      H,
      rect: pc.rect,
      boxes: regs.map((r) => toCropPx(r.box, pc.rect, W, H)),
      feather: featherOf(pc.pad),
      full: { prompt: full.prompt, ratio: full.ratio, size: full.size, refAssets: full.refAssets, refNodes: full.refNodes },
    },
  }
}
function watchGen(): void {
  watchOff?.()
  const check = () => {
    const g = S().gen
    if (!g) return stop()
    const b = useBoard.getState()
    const landed = b.nodes.find((x) => x.pid === g.pid)
    if (landed) {
      stop()
      landedGen(landed)
      return
    }
    const p = b.pending.find((x) => x.id === g.pid)
    if (!p) {
      stop()
      set({ gen: null, view: 'cur' })
      return
    }
    if (p.status === 'failed') {
      stop()
      set({ gen: null, view: 'cur', genErr: p.error || ['没改成', '可以再试一次'] })
    }
  }
  const stop = () => {
    watchOff?.()
    watchOff = null
  }
  watchOff = useBoard.subscribe(check)
  check()
}
function landedGen(node: BoardNode): void {
  const st = S()
  const keep = !!st.gen?.keep
  set({ gen: null, genErr: null })
  if (!st.open) return
  set({ cur: node.id, view: 'cur', ...(keep ? {} : { cards: [], regions: [], whole: '', ratio: '' }), sel: null, pop: false, editing: null })
  void ensureDetect(node.id)
}
export async function cancelGen(): Promise<void> {
  const g = S().gen
  if (!g) return
  if (Date.now() - g.t0 < 1500) return
  if (await confirmCancel(g.pid)) set({ gen: null, view: 'cur' })
}
export function clearErr(): void {
  set({ genErr: null })
}
export function resumeWatch(): void {
  if (S().gen && !watchOff) watchGen()
}

export type ExtractKind = 'bg' | 'cut' | 'layers'
export function extractModel(): { m: ImageModel; size: string } | undefined {
  const list = editModels()
  const cur = curModel()
  const order = cur ? [cur, ...list.filter((x) => x !== cur)] : list
  for (const m of order) {
    const want = curSize(m)
    if (bgNow(m.name, want)) return { m, size: want }
    const ok = sizesOf(m).find((sz) => bgNow(m.name, sz))
    if (ok) return { m, size: ok }
  }
  return undefined
}
export function layersModel(name?: string): ImageModel | undefined {
  const list = (useSession.getState().catalog?.image || []).filter((m) => m.layers && /^Nano-Banana-3-Layers/i.test(nbKey(m.name)))
  if (name) return list.find((m) => nbKey(m.name) === nbKey(name))
  return list.find((m) => nbKey(m.name) === 'Nano-Banana-3-Layers') || list[0]
}
export function layersSize(m: ImageModel): string {
  const list = m.tiers.filter((t) => t !== '8K' && t.toLowerCase() !== 'auto')
  return list.length ? nearTier(list, curSize()) : m.tiers[0] || '1K'
}
export function extractPrice(kind: ExtractKind): { v: number; text: string } {
  if (kind === 'layers') {
    const m = layersModel()
    if (!m) return { v: 0, text: '' }
    const v = imageTotal(m, { model: m.name, size: layersSize(m), ratio: AUTO, count: 1 }, 1)
    return { v, text: cost(v, m) + (m.lflat ? ' / 层' : '') }
  }
  const x = extractModel()
  if (!x) return { v: 0, text: '' }
  const n = nodeOf(S().cur)
  const refs = kind === 'cut' || (kind === 'bg' && S().regions.some((r) => r.id === S().sel)) ? 2 : 1
  const ratio = n ? ratioFor(x.m, n, x.size, refs) : '1:1'
  const v = imageTotal(x.m, { model: x.m.name, size: x.size, ratio, count: 1 }, refs)
  return { v, text: cost(v, x.m) }
}
export function bgPrompt(label?: string): string {
  if (label)
    return [
      `图 2 是标注图：在图 1 上用编号 1 的彩色方框标出了要保留的东西（${label}）。`,
      '只保留这一个东西，画面里其它所有东西（背景、别的人物和物体）全部去掉，变成透明背景，输出透明背景的 PNG 图片。',
      '保留的东西位置、大小、形状、颜色、文字和细节都和图 1 完全一样，不要移动、不要放大；边缘干净自然，头发丝、半透明的部分也保留。',
      '输出的图里绝对不要出现方框、编号、文字、投影或水印。',
    ].join('\n')
  return '把图 1 的背景完全去掉，输出透明背景的 PNG 图片。画面里的主体（人物、产品或主要物体）完整保留，边缘干净自然，头发丝、半透明的部分也保留；主体的位置、大小、颜色、文字和细节都和图 1 完全一样。不要添加任何新东西、投影、文字或水印。'
}
export function cutPrompt(label: string): string {
  return [
    `图 2 是标注图：在图 1 上用编号 1 的彩色方框标出了要提取的东西（${label}）。`,
    '只保留这一个物体，画面里其它所有东西（人物、背景、别的物体）全部去掉，输出透明背景的 PNG 图片。',
    '如果这个物体有被别的东西挡住、或被画面边缘切掉的部分，按它本来的样子补全，得到一个完整的物体。',
    '物体的形状、颜色、材质、文字和细节都和图 1 保持一致，完整地放在画面中间；输出的图里绝对不要出现方框、编号、文字或水印。',
  ].join('\n')
}
const jobWatch = new Map<string, () => void>()
let layering = false
export async function extract(kind: ExtractKind, opt?: { model?: string }): Promise<boolean> {
  const st = S()
  if (st.gen || (kind === 'bg' && (applying || expanding))) return (toast('正在生成新版本，出好后再提取'), false)
  if (kind === 'layers') {
    if (layering) return false
    layering = true
    try {
      return await extractRun(kind, st, opt)
    } finally {
      layering = false
    }
  }
  if (kind !== 'bg') return extractRun(kind, st, opt)
  applying = true
  try {
    return await extractRun(kind, st)
  } finally {
    applying = false
  }
}
async function extractRun(kind: ExtractKind, st: ReturnType<typeof S>, opt?: { model?: string }): Promise<boolean> {
  const n = nodeOf(st.cur)
  if (!n || !n.asset) return (toast('这张图不在了'), false)
  const r = st.regions.find((x) => x.id === st.sel)
  if (kind === 'cut' && !r) return (toast('先选一块区域'), false)
  let snap: GenSnapshot
  let model: ImageModel
  if (kind === 'layers') {
    const m = layersModel(opt?.model)
    if (!m) return (toast('现在不能拆图层'), false)
    model = m
    snap = { kind: 'image', model: m.name, prompt: '', ratio: AUTO, size: layersSize(m), refAssets: [n.asset], refNodes: [n.id], layers: { max: LAYER_DEFAULT, text: false }, ed: '拆图层' }
  } else {
    const x = extractModel()
    if (!x) return (toast('现在不能提取'), false)
    model = x.m
    const refAssets = [n.asset]
    if ((kind === 'cut' || kind === 'bg') && r) {
      const blob = await host.loadImage(n.asset).catch(() => null)
      const an = blob ? await drawAnnotation(blob, [r], new Map([[r.id, 1]])) : null
      if (!an) return (toast('标注图没画出来，再试一次'), false)
      refAssets.push((await host.saveImage(an)).id)
    }
    const ratio = ratioFor(x.m, n, x.size, refAssets.length)
    const fixed = fixImageParams({ model: x.m.name, size: x.size, ratio, count: 1 }, x.m, refAssets.length).params
    snap = { kind: 'image', model: x.m.name, prompt: kind === 'bg' ? bgPrompt(r?.label) : cutPrompt(r!.label), ratio: fixed.ratio, size: fixed.size, bg: true, refAssets, refNodes: refAssets.map((_, i) => (i === 0 ? n.id : null)), ed: kind === 'bg' ? '移除背景' : '提取' }
    if (kind === 'bg') snap.edit = { root: st.open?.root || n.id, n: 0 }
  }
  const label = kind === 'bg' ? '移除背景' : kind === 'layers' ? '拆图层' : r!.label
  useBoard.setState({ lastEdited: n.id })
  const ids = await submitImages({ snap, count: 1, model, sources: [n.id], anchor: n.id })
  if (!ids.length) return false
  if (kind === 'bg') {
    if (S().gen) return true
    set({ gen: { pid: ids[0], base: n.id, t0: Date.now(), expect: expectMs(snap.size || '2K'), keep: true }, genErr: null, view: 'gen', sel: null, pop: false, editing: null, moveTo: null, regions: pruneRegions(S()) })
    watchGen()
    return true
  }
  const job: Job = { id: newId('j'), pid: ids[0], label, kind, state: 'run', t: Date.now() }
  set({ jobs: [...S().jobs.filter((j) => Date.now() - j.t < 60_000 || j.state === 'run'), job] })
  deselect()
  const check = () => {
    const b = useBoard.getState()
    const landed = b.nodes.find((x) => x.pid === job.pid)
    const p = b.pending.find((x) => x.id === job.pid)
    const next: Job['state'] | null = landed ? 'done' : !p ? 'fail' : p.status === 'failed' ? 'fail' : null
    if (!next) return
    jobWatch.get(job.id)?.()
    jobWatch.delete(job.id)
    if (!landed && !p) {
      set({ jobs: S().jobs.filter((j) => j.id !== job.id) })
      return
    }
    set({ jobs: S().jobs.map((j) => (j.id === job.id ? { ...j, state: next, node: landed?.id, t: Date.now() } : j)) })
  }
  jobWatch.set(job.id, useBoard.subscribe(check))
  check()
  return true
}
export function dropJob(id: string): void {
  set({ jobs: S().jobs.filter((j) => j.id !== id) })
}
export async function cancelJob(id: string): Promise<boolean> {
  const j = S().jobs.find((x) => x.id === id)
  if (!j || j.state !== 'run') return false
  return confirmCancel(j.pid)
}
export function layerCount(pid: string): number {
  const nodes = useBoard.getState().nodes
  const base = nodes.find((x) => x.pid === pid)
  if (!base) return 0
  const lay = (base as { lay?: unknown[] }).lay
  if (Array.isArray(lay)) return lay.length
  if (!base.snap?.layers) return 1
  type LN = { hidden?: boolean; kind: string; sources?: string[]; sentAt?: number; snap?: { layers?: unknown; ly?: string } }
  const b = base as unknown as LN
  const src = (b.sources || []).join('|')
  return (nodes as unknown as LN[]).filter((n) => !n.hidden && n.kind === 'image' && !!n.snap?.layers && !n.snap.ly && n.sentAt === b.sentAt && (n.sources || []).join('|') === src).length
}

const FULL: Box = { x: 0, y: 0, w: 1, h: 1 }
const st0 = () => S()
export function setTool(t: Tool): void {
  const st = S()
  if ((t === 'crop' || t === 'adjust') && (st.gen || applying || expanding)) return toast('正在生成新版本，出好后再用')
  const side = t === 'crop' || t === 'adjust'
  set({ tool: t, crop: t === 'crop' ? FULL : null, adj: t === 'adjust' ? { ...ADJ0 } : null, sel: side ? null : st.sel, pop: side ? false : st.pop, moveTo: side ? null : st.moveTo })
}
export function setCrop(b: Box | null): void {
  set({ crop: b })
}
export function canExpand(n = nodeOf(S().cur)): boolean {
  return !!n && !!toolModel('outpaint') && !outpaintBlock(n)
}
export function expandPrice(e: Expand): { v: number; text: string } {
  const m = toolModel('outpaint')
  if (!m) return { v: 0, text: '' }
  const v = toolPrice(m, { kind: 'outpaint', expand: e })
  return { v, text: cost(v, m) }
}
function addLocal(n: BoardNode, a: { id: string; mime: string; width: number; height: number; expires?: number }, title: string, wScale: number, keepCards = false): BoardNode {
  const s = useBoard.getState()
  const W = Math.max(160, Math.round(n.width * Math.max(0.5, wScale)))
  const H = Math.round((W * a.height) / Math.max(1, a.width))
  const [box] = core.placeNear(n, [...s.nodes, ...s.pending], [{ width: W, height: H }])
  const node: BoardNode = {
    id: core.makeNodeId(),
    kind: 'image',
    asset: a.id,
    mime: a.mime,
    natW: a.width,
    natH: a.height,
    ...box,
    zIndex: core.maxZ(s.nodes) + 1,
    origin: 'crop',
    createdAt: Date.now(),
    exp: a.expires,
    title,
    sources: [n.id],
    er: S().open?.root || n.id,
  }
  addNodesUndoable([node], false)
  set({ crop: null, adj: null, tool: 'select', cur: node.id, view: 'cur', ...(keepCards ? {} : { regions: [], cards: [] }), sel: null, pop: false, moveTo: null })
  void ensureDetect(node.id)
  return node
}
export async function confirmCrop(): Promise<BoardNode | null> {
  const st = S()
  const n = nodeOf(st.cur)
  const b = st.crop
  if (!n || !b) return null
  const mode = cropMode(b)
  if (mode.mode === 'expand') return (await confirmExpand(mode.expand!)) ? n : null
  if (mode.mode !== 'crop' || b.w < 0.02 || b.h < 0.02) return null
  const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y), x1 = Math.min(1, b.x + b.w), y1 = Math.min(1, b.y + b.h)
  try {
    const blob = await cropAsset(n.asset, { x: x0 * n.natW, y: y0 * n.natH, w: (x1 - x0) * n.natW, h: (y1 - y0) * n.natH })
    if (!blob) return (toast('裁剪没有成功'), null)
    const a = await host.saveImage(blob)
    return addLocal(n, a, '裁剪', x1 - x0)
  } catch {
    return (toast('裁剪没有成功，再试一次'), null)
  }
}
let expanding = false
export async function confirmExpand(e: Expand): Promise<boolean> {
  const st = S()
  if (st.gen || expanding || applying) return (toast('正在生成新版本，出好后再扩图'), false)
  const n = nodeOf(st.cur)
  if (!n || !n.asset) return (toast('这张图不在了'), false)
  const m = toolModel('outpaint')
  if (!m) return (toast('现在不能扩图'), false)
  const bad = outpaintBlock(n) || expandBad(e)
  if (bad) return (toast(bad), false)
  expanding = true
  try {
    const o = expandOut(n.natW || 1, n.natH || 1, e)
    const snap: GenSnapshot = {
      kind: 'image',
      model: m.name,
      prompt: '',
      ratio: `${o.w}:${o.h}`,
      size: '1K',
      tool: { kind: 'outpaint', expand: e },
      refAssets: [n.asset],
      refNodes: [n.id],
      edit: { root: st.open?.root || n.id, n: 0 },
      ed: '扩图',
    }
    useBoard.setState({ lastEdited: n.id })
    const ids = await submitImages({ snap, count: 1, model: m, sources: [n.id], anchor: n.id })
    if (!ids.length) return false
    set({ crop: null, tool: 'select', gen: { pid: ids[0], base: n.id, t0: Date.now(), expect: 40_000 }, genErr: null, view: 'gen', sel: null, pop: false, editing: null })
    watchGen()
    return true
  } catch {
    toast('扩图没有提交成功，再试一次')
    return false
  } finally {
    expanding = false
  }
}
export function setAdj(a: Adjust): void {
  set({ adj: a })
}
export async function confirmAdjust(): Promise<BoardNode | null> {
  const st = S()
  const n = nodeOf(st.cur)
  const a = st.adj
  if (!n || !a) return null
  if (isPlain(a)) return (set({ adj: null, tool: 'select' }), null)
  const blob = await host.loadImage(n.asset).catch(() => null)
  const out = blob ? await renderAdjusted(blob, a).catch(() => null) : null
  if (!out) return (toast('调色没有成功，再试一次'), null)
  try {
    const saved = await host.saveImage(out)
    return addLocal(n, saved, '调色', 1, true)
  } catch {
    return (toast('调色的图没存上，再试一次'), null)
  }
}

export function _resetEdit(): void {
  watchOff?.()
  watchOff = null
  for (const f of jobWatch.values()) f()
  jobWatch.clear()
  inflight.clear()
  useEdit.setState({ ...init(), model: '', size: '2K', inpaint: false, det: {} })
}
