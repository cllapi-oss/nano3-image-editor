import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, CheckCheck, ChevronDown, Crop as CropIcon, Download, Eraser, Focus, ImagePlus, Loader2, MousePointer2, Palette, Settings2, SquareDashed, ImageMinus, X, ArrowUp, Type, Ban, ScanLine, Layers, ScanSearch, Move, SlidersHorizontal } from 'lucide-react'
import { useBoard, select } from '../doc/store'
import type { BoardNode } from '../doc/types'
import { useNodeSrc, downloadNodes } from '../doc/media'
import { panToBox, areaSize } from '../doc/runner'
import { host } from '../host'
import { toast } from '../app/toast'
import { useSession } from '../app/session'
import * as E from '../edit/store'
import { useEdit, type Tab } from '../edit/store'
import { bgRamp, boxCorners, boxFrom, cardText, dragBox, scaleBox, fakeProgress, hitTest, textOf, type Box, type Card, type CardRef, type Grip, type Region } from '../edit/logic'
import { sampleHalves } from '../edit/draw'
import { ADJ0, ADJ_KEYS, OUT_LIMIT, adjustPixels, cropMode, dragCrop, type Adjust, type CropGrip } from '../edit/adjust'
import { expandOut } from '../doc/imgtool'
import { EDITOR_NAME } from '../edit/name'
import { INPAINT_TEXT } from '../edit/inpaint'
import { ColorPicker } from './ColorPicker'
import { LayersEntry, LayersView, openLayers } from './LayersView'
import '../edit/studio.css'

const NO_NODE = { asset: '', kind: 'image' as const }

export function EditStudio() {
  const open = useEdit((s) => s.open)
  if (!open) return null
  return <Studio key={open.root} />
}

function Studio() {
  const st = useEdit()
  const cur = useBoard((s) => s.nodes.find((n) => n.id === st.cur))
  const nodes = useBoard((s) => s.nodes)
  const versions = useMemo(() => (st.open ? E.versionsOf(st.open.root, nodes) : []), [st.open, nodes])
  useEffect(() => {
    if (cur) return
    if (versions.length) E.showVersion(versions[versions.length - 1].id)
    else E.closeEdit()
  }, [cur, versions])
  useEffect(() => E.resumeWatch(), [])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (E.pressEsc()) E.closeEdit()
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  if (!cur) return null
  return (
    <div className="es" role="dialog" aria-label={EDITOR_NAME}>
      <Backdrop node={cur} />
      <div className="es-top">
        <button className="es-ghost" onClick={E.closeEdit} title="回到图库（Esc）">
          <ArrowLeft size={18} />
          <span>返回图库</span>
        </button>
        <div className="es-title">{EDITOR_NAME}</div>
        <div className="es-tr">
          <LayersEntry />
          <button className="es-ghost" title="下载当前版本" aria-label="下载当前版本" onClick={() => void downloadNodes([cur])}>
            <Download size={17} />
          </button>
          <button className="es-white" onClick={E.closeEdit}>
            完成
          </button>
        </div>
      </div>
      <div className="es-main">
        <div />
        <Stage node={cur} />
        <History versions={versions} />
      </div>
      <BottomOrAdjust />
      <Jobs />
      <Hint />
      <LayersView />
    </div>
  )
}

function Backdrop({ node }: { node: BoardNode }) {
  const { src } = useNodeSrc(node, false)
  const [layers, setLayers] = useState<{ c: string; b: string; k: number }[]>([{ c: '#363633', b: '#3b3b3b', k: 0 }])
  useEffect(() => {
    if (!src) return
    let alive = true
    void sampleHalves(src).then((hv) => {
      if (!alive || !hv) return
      const r = bgRamp(hv[0], hv[1])
      setLayers((l) => (l[l.length - 1].b === r.bottom && l[l.length - 1].c === r.top ? l : [...l.slice(-1), { c: r.top, b: r.bottom, k: Date.now() }]))
    })
    return () => {
      alive = false
    }
  }, [src])
  return (
    <div className="es-bgs" aria-hidden>
      {layers.map((l) => (
        <div key={l.k} className="es-bg" data-c={l.b} style={{ background: `linear-gradient(${l.c}, ${l.b})` }} />
      ))}
    </div>
  )
}

function Tools({ off = 0 }: { off?: number }) {
  const tool = useEdit((s) => s.tool)
  const busy = useEdit((s) => s.view === 'gen')
  const loading = useEdit((s) => s.det[s.cur] === 'loading')
  const items: { k: E.Tool; icon: React.ReactNode; tip: string }[] = [
    { k: 'select', icon: <MousePointer2 size={17} />, tip: '选择：点认出来的东西，或在空白处拖一个框' },
    { k: 'box', icon: <SquareDashed size={17} />, tip: '框选：在图上拖一个框（框住哪里改哪里）' },
    { k: 'crop', icon: <CropIcon size={17} />, tip: E.canExpand() ? '裁剪与扩图：拖框的边角，往里收是裁剪（不花钱），拉到图外面是扩图（自动补全画面）' : '裁剪：拖框的边角，留下框里的部分（不花钱）' },
    { k: 'adjust', icon: <SlidersHorizontal size={17} />, tip: '调色：光晕、曝光、对比、饱和、阴影、高光、色温、色调、暗角，实时预览（不花钱）' },
  ]
  return (
    <div className="es-tools" style={off ? { right: `calc(100% + ${12 + off}px)` } : undefined} onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      {items.map((it) => (
        <button key={it.k} className={'es-tool' + (tool === it.k ? ' on' : '')} title={it.tip} aria-label={it.tip} aria-pressed={tool === it.k} disabled={busy} onClick={() => E.setTool(it.k)}>
          {it.icon}
        </button>
      ))}
      <LayersTool busy={busy} />
      <i className="es-tsep" />
      <button className="es-tool" title="重新识别：再认一次图里的东西（约几厘钱）" aria-label="重新识别" disabled={busy || loading} onClick={() => void E.redetect()}>
        {loading ? <Loader2 size={17} className="spin" /> : <ScanSearch size={17} />}
      </button>
    </div>
  )
}

function LayersTool({ busy }: { busy: boolean }) {
  useEdit((s) => s.model + s.size + s.cur)
  useSession((s) => s.catalog)
  const [open, setOpen] = useState(false)
  const [going, setGoing] = useState(false)
  const lock = useRef(false)
  const has = !!E.layersModel()
  useEffect(() => {
    if (busy || !has) setOpen(false)
  }, [busy, has])
  const box = useRef<HTMLDivElement | null>(null)
  const btn = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!open || !has) return
    const out = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || document.querySelector('.lv')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      setOpen(false)
      btn.current?.focus()
    }
    document.addEventListener('pointerdown', out, true)
    window.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', out, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [open, has])
  if (!has) return null
  const p = E.extractPrice('layers').text
  const tip = `拆图层：把整张图拆成底图 + 每个元素一层，按层收费，一般 3～8 层 · ${p}`
  const go = async () => {
    if (lock.current || busy) return
    lock.current = true
    setGoing(true)
    try {
      if (await E.extract('layers')) setOpen(false)
    } finally {
      lock.current = false
      setGoing(false)
    }
  }
  return (
    <div className="es-ltool" ref={box}>
      <button ref={btn} className={'es-tool' + (open ? ' on' : '')} title={tip} aria-label={tip} aria-haspopup="dialog" aria-expanded={open} disabled={busy} onClick={() => {
          if (!open) E.dismissPop()
          setOpen(!open)
        }}>
        <Layers size={17} />
      </button>
      {open && (
        <div className="es-lconfirm" role="dialog" aria-label="拆图层">
          <b>拆图层</b>
          <p>把整张图拆成底图 + 每个元素一层（透明 PNG），放回原来的位置。</p>
          <p className="es-lprice">
            按拆出的层数收费，一般 3～8 层 · <em>{p}</em>
          </p>
          <div className="es-lbtns">
            <button className="es-ghost" onClick={() => setOpen(false)}>
              取消
            </button>
            <button className="es-white" disabled={going || busy} onClick={() => void go()}>
              {going ? '开始拆…' : '开始拆'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export const ROOM_MIN = 140
export function roomFit(FW: number, FH: number, AW: number, AH: number): { W: number; H: number; out: { x: number; y: number } } {
  const span = 1 + 2 * OUT_LIMIT
  const k0 = Math.min(1, Math.min(AW / span / Math.max(1, FW), AH / span / Math.max(1, FH)))
  const kMin = Math.min(1, ROOM_MIN / Math.max(1, FW, FH))
  const k = Math.max(k0, kMin)
  const W = Math.max(1, Math.floor(FW * k + 1e-9))
  const H = Math.max(1, Math.floor(FH * k + 1e-9))
  const o = (a: number, b: number) => Math.max(0, Math.min(OUT_LIMIT, Math.floor(((a - b) / 2 / b) * 1000) / 1000))
  return { W, H, out: { x: o(AW, W), y: o(AH, H) } }
}
function useFit(ref: React.RefObject<HTMLDivElement | null>, w: number, h: number): { W: number; H: number; AW: number; AH: number } {
  const [sz, setSz] = useState({ W: 0, H: 0, AW: 0, AH: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const calc = () => {
      const aw = el.clientWidth - 24
      const ah = el.clientHeight - 16
      const k = Math.min(aw / Math.max(1, w), ah / Math.max(1, h))
      setSz({ W: Math.max(1, Math.floor(w * k)), H: Math.max(1, Math.floor(h * k)), AW: Math.max(1, aw), AH: Math.max(1, ah) })
    }
    calc()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(calc) : null
    ro?.observe(el)
    window.addEventListener('resize', calc)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', calc)
    }
  }, [ref, w, h])
  return sz
}

type Drag =
  | { kind: 'draw'; x0: number; y0: number; x1: number; y1: number; crop: boolean; hit: string | null; moved: boolean }
  | { kind: 'grip'; g: Grip; id: string; x0: number; y0: number; box: Box }
  | { kind: 'pend'; g: Grip | 'rot'; x0: number; y0: number; px: number; py: number }
  | { kind: 'dest'; g: Grip | 'rot'; x0: number; y0: number; box: XBox; a0: number }
  | { kind: 'crop'; g: CropGrip; x0: number; y0: number; box: Box }

function Stage({ node }: { node: BoardNode }) {
  const st = useEdit()
  const wrap = useRef<HTMLDivElement | null>(null)
  const img = useRef<HTMLDivElement | null>(null)
  const { W: FW, H: FH, AW, AH } = useFit(wrap, node.natW || 1, node.natH || 1)
  const roomy = st.tool === 'crop' && E.canExpand(node)
  const { W, H, out } = roomy ? roomFit(FW, FH, AW, AH) : { W: FW, H: FH, out: { x: 0, y: 0 } }
  const { src } = useNodeSrc(node, true)
  const [hover, setHover] = useState<string | null>(null)
  const [drag, setDragState] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const setDrag = (d: Drag | null) => { dragRef.current = d; setDragState(d) }
  const autos = E.autoRegions(st)
  const all: Region[] = [...autos, ...st.regions]
  const sel = st.regions.find((r) => r.id === st.sel) || null
  const genView = st.view === 'gen' && !!st.gen
  const side = !!(st.adj || st.crop)
  const det = st.det[st.cur]
  const pt = (e: React.PointerEvent) => {
    const r = img.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const onDown = (e: React.PointerEvent) => {
    if (genView || e.button !== 0 || st.tool === 'adjust' || st.tool === 'crop') return
    const p = pt(e)
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const hit = st.tool === 'select' ? hitTest(all, p.x, p.y) : null
    setDrag({ kind: 'draw', x0: p.x, y0: p.y, x1: p.x, y1: p.y, crop: false, hit: hit ? hit.id : null, moved: false })
  }
  const onMove = (e: React.PointerEvent) => {
    const p = pt(e)
    const drag = dragRef.current
    if (drag?.kind === 'draw') {
      const moved = drag.moved || Math.abs(p.x - drag.x0) > 0.012 || Math.abs(p.y - drag.y0) > 0.012
      setDrag({ ...drag, x1: p.x, y1: p.y, moved })
      return
    }
    if (drag?.kind === 'grip') {
      E.moveRegion(drag.id, dragBox(drag.box, drag.g, p.x - drag.x0, p.y - drag.y0))
      return
    }
    if (drag?.kind === 'pend') {
      if (Math.abs(p.x - drag.x0) < 0.008 && Math.abs(p.y - drag.y0) < 0.008) return
      const to = E.beginMove()
      if (!to) return setDrag(null)
      const d: Drag = { kind: 'dest', g: drag.g, x0: drag.x0, y0: drag.y0, box: to, a0: angAt(to, drag.px, drag.py) }
      setDrag(d)
      return applyDest(d, p, e)
    }
    if (drag?.kind === 'dest') return applyDest(drag, p, e)
    if (drag?.kind === 'crop') {
      E.setCrop(dragCrop(drag.box, drag.g, p.x - drag.x0, p.y - drag.y0, out))
      return
    }
    if (genView || st.tool !== 'select') return setHover(null)
    const h = hitTest(all, p.x, p.y)
    setHover(h ? h.id : null)
  }
  const onUp = (e: React.PointerEvent) => {
    if (dragRef.current?.kind === 'draw') onMove(e)
    const d = dragRef.current
    setDrag(null)
    if (d?.kind === 'pend') {
      const p = pt(e)
      const hit = st.tool === 'select' ? hitTest(all, p.x, p.y) : null
      return E.pickRegion(hit ? hit.id : st.sel!)
    }
    if (!d || d.kind !== 'draw') return
    const b = boxFrom(d.x0, d.y0, d.x1, d.y1)
    if (d.moved && b.w >= 0.02 && b.h >= 0.02) {
      if (d.crop) E.setCrop(b)
      else E.addBox(b)
      return
    }
    if (d.crop) return
    if (d.hit) return E.pickRegion(d.hit)
    if (st.sel || st.pop) E.deselect()
  }
  const angAt = (b: Box, px: number, py: number) => (Math.atan2((py - (b.y + b.h / 2)) * H, (px - (b.x + b.w / 2)) * W) * 180) / Math.PI
  const applyDest = (d: Extract<Drag, { kind: 'dest' }>, p: { x: number; y: number }, _e: React.PointerEvent) => {
    const dx = p.x - d.x0
    const dy = p.y - d.y0
    if (d.g === 'rot') {
      let r = (d.box.r || 0) + angAt(d.box, p.x, p.y) - d.a0
      r = ((r + 540) % 360) - 180
      if (Math.abs(r) < 3) r = 0
      return E.setMoveTo({ ...d.box, r: Math.round(r) })
    }
    if (d.g === 'move') return E.setMoveTo({ ...dragBox(d.box, 'move', dx, dy), r: d.box.r || 0 })
    const a = (-(d.box.r || 0) * Math.PI) / 180
    const px = dx * W
    const py = dy * H
    return E.setMoveTo({ ...scaleBox(d.box, d.g, (px * Math.cos(a) - py * Math.sin(a)) / W, (px * Math.sin(a) + py * Math.cos(a)) / H), r: d.box.r || 0 })
  }
  const boxGrip = (g: Grip | 'rot', moving: boolean) => (e: React.PointerEvent) => {
    if (g === 'move' && !moving && st.tool !== 'select') return
    e.stopPropagation()
    if (e.button !== 0 || genView) return
    ;(img.current?.parentElement as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
    const p = pt(e)
    if (moving && st.moveTo) setDrag({ kind: 'dest', g, x0: p.x, y0: p.y, box: st.moveTo, a0: angAt(st.moveTo, p.x, p.y) })
    else setDrag({ kind: 'pend', g, x0: p.x, y0: p.y, px: p.x, py: p.y })
  }
  const cropGrip = (g: CropGrip) => (e: React.PointerEvent) => {
    e.stopPropagation()
    if (e.button !== 0 || !st.crop) return
    ;(img.current?.parentElement as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
    const p = pt(e)
    setDrag({ kind: 'crop', g, x0: p.x, y0: p.y, box: st.crop })
  }
  const hovered = hover && hover !== st.sel ? all.find((r) => r.id === hover) : null
  const flashing = Array.isArray(det) && Date.now() - st.flash < 1600 && !genView
  const drawBox = drag?.kind === 'draw' && drag.moved ? boxFrom(drag.x0, drag.y0, drag.x1, drag.y1) : null
  const pos = (b: Box) => ({ left: b.x * W, top: b.y * H, width: b.w * W, height: b.h * H })
  const cursor = genView ? 'default' : st.tool === 'select' ? (hovered ? 'pointer' : 'crosshair') : 'crosshair'
  return (
    <div className="es-stage" ref={wrap}>
      <div className="es-imgw" style={{ width: W, height: H }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)} onLostPointerCapture={() => setDrag(null)} onPointerLeave={() => !dragRef.current && setHover(null)}>
        <Tools off={roomy ? Math.round(out.x * W) : 0} />
        <div className="es-img" ref={img} style={{ cursor }}>
          {genView ? <GenBlur base={st.gen!.base} /> : st.adj && src ? <AdjustView src={src} a={st.adj} /> : src ? <img key={node.id} className="es-pic" src={src} alt="" draggable={false} /> : <div className="es-ph"><Loader2 className="spin" /></div>}
        </div>
        {!genView && (
          <div className="es-ov">
            {flashing &&
              (det as { box: Box }[]).map((o, i) => <div key={'f' + i + st.flash} className="es-box es-flash" style={{ ...pos(o.box), animationDelay: i * 40 + 'ms', zIndex: 10 + i }} />)}
            {}
            {all.map((r) => (r.id === st.sel ? null : <div key={r.id} className={'es-box es-seg' + (hovered?.id === r.id ? ' on' : '')} style={pos(r.box)} />))}
            {hovered && (
              <span key={hovered.id} className="es-name" style={{ left: Math.max(40, Math.min(W - 40, (hovered.box.x + hovered.box.w / 2) * W)), top: Math.min(H - 34, (hovered.box.y + hovered.box.h) * H - 23) }}>
                {hovered.label}
              </span>
            )}
            {!side && <Moves W={W} H={H} />}
            {!side && <Tags W={W} H={H} dim={!!(sel && st.pop)} />}
            {sel && st.moveTo && st.tab === 'move' && (
              <>
                <svg className="es-arrows" width={W} height={H} aria-hidden>
                  <Beams from={sel.box} to={st.moveTo} W={W} H={H} />
                </svg>
                <div className="es-box es-dest" style={rotStyle(st.moveTo, W, H)} title="拖动 = 移动，拉四角 = 缩放，拖顶上圆点 = 旋转" onPointerDown={boxGrip('move', true)}>
                  {(['nw', 'ne', 'sw', 'se'] as const).map((g) => (
                    <i key={g} className={'es-grip ' + g} onPointerDown={boxGrip(g, true)} />
                  ))}
                  <i className="es-rot" title="拖动旋转" onPointerDown={boxGrip('rot', true)} />
                </div>
                <MovePill to={st.moveTo} W={W} H={H} />
              </>
            )}
            {sel && (
              <div className={'es-box es-sel' + (st.tab === 'move' && st.moveTo ? ' from' : '')} style={pos(sel.box)} title={st.tab === 'move' || st.pop ? undefined : '拖动 = 移动，拉四角 = 缩放，拖顶上圆点 = 旋转'} onPointerDown={st.tab === 'move' && st.moveTo ? undefined : boxGrip('move', false)}>
                {!(st.tab === 'move' && st.moveTo) && (
                  <>
                    {(['nw', 'ne', 'sw', 'se'] as const).map((g) => (
                      <i key={g} className={'es-grip ' + g} onPointerDown={boxGrip(g, false)} />
                    ))}
                    <i className="es-rot" title="拖动旋转" onPointerDown={boxGrip('rot', false)} />
                  </>
                )}
              </div>
            )}
            {drawBox && <div className={'es-box es-draw' + (drag?.kind === 'draw' && drag.crop ? ' crop' : '')} style={pos(drawBox)} />}
            {st.crop && <CropBox b={st.crop} W={W} H={H} node={node} grip={cropGrip} room={roomy ? (AH - H) / 2 + 8 : (FH - H) / 2 + 8} />}
            {sel && st.pop && !(st.tab === 'move' && st.moveTo) && <Pop region={sel} W={W} H={H} />}
          </div>
        )}
      </div>
    </div>
  )
}

function GenBlur({ base }: { base: string }) {
  const n = useBoard((s) => s.nodes.find((x) => x.id === base))
  const motion = !(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) && document.documentElement.dataset.motion !== 'off'
  const { src } = useNodeSrc(n || NO_NODE, false)
  return (
    <div className="es-gen" aria-label="正在生成">
      {}
      <svg aria-hidden>
        <filter id="es-liquid" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.004 0.007" numOctaves="2" seed="7">
            {motion && <animate attributeName="baseFrequency" dur="9s" values="0.004 0.007;0.007 0.004;0.004 0.007" repeatCount="indefinite" />}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale="70" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      {src && <img src={src} alt="" draggable={false} />}
    </div>
  )
}

function CropBox({ b, W, H, node, grip, room }: { b: Box; W: number; H: number; node: BoardNode; grip: (g: CropGrip) => (e: React.PointerEvent) => void; room: number }) {
  const [busy, setBusy] = useState(false)
  const m = cropMode(b)
  const cx1 = Math.max(0, b.x)
  const cy1 = Math.max(0, b.y)
  const cx2 = Math.min(1, b.x + b.w)
  const cy2 = Math.min(1, b.y + b.h)
  let label = '拖框的边角：往里收是裁剪'
  let price = ''
  if (m.mode === 'expand' && m.expand) {
    const o = expandOut(node.natW || 1, node.natH || 1, m.expand)
    price = E.expandPrice(m.expand).text
    label = `扩图 ${node.natW}×${node.natH} → ${o.w}×${o.h}` + (m.mixed ? '（往里收的边按原图边）' : '')
  } else if (m.mode === 'crop') label = `裁剪 ${Math.round(b.w * (node.natW || 0))}×${Math.round(b.h * (node.natH || 0))}`
  else if (E.canExpand(node)) label = '拖框的边角：往里收是裁剪，拉到图外面是扩图'
  const bottom = (b.y + b.h) * H
  return (
    <>
      {m.mode === 'expand' && <div className="es-expfill" style={{ left: b.x * W, top: b.y * H, width: b.w * W, height: b.h * H }} />}
      {m.mode === 'crop' && <div className="es-cropmask" style={{ clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${cx1 * 100}% ${cy1 * 100}%, ${cx1 * 100}% ${cy2 * 100}%, ${cx2 * 100}% ${cy2 * 100}%, ${cx2 * 100}% ${cy1 * 100}%, ${cx1 * 100}% ${cy1 * 100}%)` }} />}
      <div className={'es-box es-cropbox' + (m.mode === 'expand' ? ' out' : '')} style={{ left: b.x * W, top: b.y * H, width: b.w * W, height: b.h * H }} onPointerDown={grip('move')}>
        {(['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e'] as const).map((g) => (
          <i key={g} className={'es-cgrip ' + g} onPointerDown={grip(g)} />
        ))}
      </div>
      <div className="es-cropbar" style={{ left: W / 2, transform: 'translateX(-50%)', top: Math.max(bottom, H) + 58 <= H + room ? Math.max(bottom, H) + 10 : H - 56 }} onPointerDown={(e) => e.stopPropagation()}>
        <span className="es-cropl">{label}</span>
        <button onClick={() => E.setTool('select')}>取消</button>
        <button
          className="es-white"
          disabled={busy || m.mode === 'none'}
          onClick={async () => {
            setBusy(true)
            try {
              await E.confirmCrop()
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? '处理中…' : m.mode === 'expand' ? `扩图 · ${price}` : '裁成新版本（不花钱）'}
        </button>
      </div>
    </>
  )
}

function AdjustView({ src, a }: { src: string; a: Adjust }) {
  const cv = useRef<HTMLCanvasElement | null>(null)
  const base = useRef<ImageData | null>(null)
  const [ready, setReady] = useState(0)
  useEffect(() => {
    let alive = true
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.src = src
    void im
      .decode()
      .then(() => {
        if (!alive || !cv.current) return
        const k = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight, 1))
        const w = Math.max(1, Math.round(im.naturalWidth * k))
        const h = Math.max(1, Math.round(im.naturalHeight * k))
        const c = cv.current
        c.width = w
        c.height = h
        const g = c.getContext('2d', { willReadFrequently: true })
        if (!g) return
        g.drawImage(im, 0, 0, w, h)
        base.current = g.getImageData(0, 0, w, h)
        setReady(Date.now())
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [src])
  useEffect(() => {
    const c = cv.current
    const b = base.current
    if (!c || !b) return
    const id = requestAnimationFrame(() => {
      const d = new ImageData(new Uint8ClampedArray(b.data), b.width, b.height)
      adjustPixels(d.data, d.width, d.height, a)
      c.getContext('2d')?.putImageData(d, 0, 0)
    })
    return () => cancelAnimationFrame(id)
  }, [a, ready])
  return <canvas ref={cv} className="es-pic es-adjcv" aria-label="调色预览" />
}
function BottomOrAdjust() {
  const adj = useEdit((s) => s.adj)
  return adj ? (
    <div className="es-bottom">
      <LayersBar />
      <AdjustPanel a={adj} />
    </div>
  ) : (
    <Bottom />
  )
}
function LayersBar() {
  const jobs = useEdit((s) => s.jobs)
  const list = jobs.filter((j) => j.kind === 'layers')
  const now = useTick(list.length > 0, 1000)
  useBoard((s) => s.nodes.length)
  const shown = list.filter((j) => j.state === 'run' || now - j.t < 60_000).slice(-2)
  if (!shown.length) return null
  return (
    <div className="es-lbars">
      {shown.map((j) => (
        <div key={j.id} className={'es-lbar slide-in ' + j.state} role="status">
          {j.state === 'run' ? <Loader2 size={15} className="spin" /> : j.state === 'done' ? <Layers size={15} /> : <X size={15} />}
          <span>
            {j.state === 'run'
              ? `正在拆图层 · 已等 ${Math.max(0, Math.round((now - j.t) / 1000))} 秒（一般约 1 分钟，可以接着改图）`
              : j.state === 'done'
                ? `已拆成 ${E.layerCount(j.pid) || ''} 层`.replace('  ', ' ')
                : '拆图层没成功，可以再试一次'}
          </span>
          {j.state === 'run' && (
            <button className="es-lbtn" onClick={() => void E.cancelJob(j.id)}>
              取消
            </button>
          )}
          {j.state === 'done' && (
            <button className="es-lbtn hi" onClick={() => openLayers(j.node)}>
              查看图层
            </button>
          )}
          {j.state !== 'run' && (
            <button className="es-x" aria-label="关掉" onClick={() => E.dropJob(j.id)}>
              <X size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
function AdjustPanel({ a }: { a: Adjust }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="es-adj pop-up" onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <div className="es-adjtop">
        <label className="es-adjtog">
          <input type="checkbox" checked={a.colorize} aria-label="上色" onChange={(e) => E.setAdj({ ...a, colorize: e.target.checked })} />
          <span>上色</span>
        </label>
        {a.colorize && (
          <label className="es-sld es-hue">
            <span>色相</span>
            <input type="range" min={0} max={360} step={1} value={a.hue} aria-label="色相" onChange={(e) => E.setAdj({ ...a, hue: +e.target.value })} />
            <em>{a.hue}</em>
          </label>
        )}
      </div>
      <div className="es-adjgrid">
        {ADJ_KEYS.map(({ k, label, min, max }) => (
          <label key={k} className="es-sld">
            <span>{label}</span>
            <input type="range" min={min} max={max} step={1} value={a[k]} aria-label={label} onChange={(e) => E.setAdj({ ...a, [k]: +e.target.value })} onDoubleClick={() => E.setAdj({ ...a, [k]: 0 })} />
            <em>{a[k] > 0 ? '+' + a[k] : a[k]}</em>
          </label>
        ))}
      </div>
      <div className="es-adjrow">
        <button onClick={() => E.setTool('select')}>取消</button>
        <button onClick={() => E.setAdj({ ...ADJ0 })}>重置</button>
        <span className="es-snote">在本机算好，不花钱</span>
        <button
          className="es-white"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await E.confirmAdjust()
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? '处理中…' : '完成'}
        </button>
      </div>
    </div>
  )
}

type XBox = Box & { r?: number }
function Beams({ from, to, W, H }: { from: Box; to: XBox; W: number; H: number }) {
  const a = boxCorners(from, 0, W, H)
  const b = boxCorners(to, to.r || 0, W, H)
  return (
    <g className="es-beams">
      {a.map((p, i) => (
        <line key={i} x1={p[0]} y1={p[1]} x2={b[i][0]} y2={b[i][1]} />
      ))}
    </g>
  )
}
const rotStyle = (b: XBox, W: number, H: number) => ({ left: b.x * W, top: b.y * H, width: b.w * W, height: b.h * H, transform: b.r ? `rotate(${b.r}deg)` : undefined })
function Moves({ W, H }: { W: number; H: number }) {
  const cards = useEdit((s) => s.cards)
  const regions = useEdit((s) => s.regions)
  const sel = useEdit((s) => s.sel)
  const moving = useEdit((s) => s.tab === 'move' && !!s.moveTo)
  const rows = cards.filter((c) => c.kind === 'move' && c.to && !(c.rid === sel && moving)).map((c) => ({ c, r: regions.find((x) => x.id === c.rid), to: { ...c.to!, r: c.rot || 0 } })).filter((x) => x.r)
  if (!rows.length) return null
  return (
    <>
      <svg className="es-arrows" width={W} height={H} aria-hidden>
        {rows.map(({ c, r, to }) => (
          <Beams key={c.id} from={r!.box} to={to} W={W} H={H} />
        ))}
      </svg>
      {rows.map(({ c, r, to }) => (
        <div key={c.id} className="es-mvpair" aria-hidden>
          <div className="es-box es-mvfrom" style={{ left: r!.box.x * W, top: r!.box.y * H, width: r!.box.w * W, height: r!.box.h * H }} />
          <div className="es-box es-mvto" style={rotStyle(to, W, H)} />
        </div>
      ))}
    </>
  )
}

function MovePill({ to, W, H }: { to: XBox; W: number; H: number }) {
  const cs = boxCorners(to, to.r || 0, W, H)
  const bottom = Math.max(...cs.map((c) => c[1]))
  const cx = (to.x + to.w / 2) * W
  const top = bottom + 46 <= H ? bottom + 10 : Math.min(...cs.map((c) => c[1])) - 46
  return (
    <div className="es-mvpill" style={{ left: Math.max(60, Math.min(W - 60, cx)), top: Math.max(4, top) }} onPointerDown={(e) => e.stopPropagation()}>
      <button className="es-mvdone" onClick={() => E.addMoveCard()}>
        完成
      </button>
      <button className="es-mvx" aria-label="不移了" title="不移了" onClick={E.cancelMove}>
        <X size={14} />
      </button>
    </div>
  )
}

function Tags({ W, H, dim }: { W: number; H: number; dim: boolean }) {
  const cards = useEdit((s) => s.cards)
  const regions = useEdit((s) => s.regions)
  const sel = useEdit((s) => s.sel)
  const rows: { c: Card; r: Region; k: number }[] = []
  for (const r of regions) {
    if (r.id === sel) continue
    cards.filter((c) => c.rid === r.id).forEach((c, k) => rows.push({ c, r, k }))
  }
  return (
    <>
      {rows.map(({ c, r, k }) => {
        const cx = (r.box.x + r.box.w / 2) * W
        const n = cards.filter((x) => x.rid === r.id).length
        const top = Math.max(22, Math.min(H - 22, (r.box.y + r.box.h / 2) * H + (k - (n - 1) / 2) * 44))
        return (
          <div key={c.id} className={'es-tag pop-in' + (c.kind === 'remove' ? ' red' : '') + (dim ? ' dim' : '')} style={{ left: Math.max(60, Math.min(W - 60, cx)), top }} onPointerDown={(e) => e.stopPropagation()}>
            <button className="es-tagb" title="点一下重新编辑" onClick={() => E.editCard(c.id)}>
              <CardBody c={c} label={r.label} />
            </button>
            <button className="es-x" aria-label="删除这项改动" title="删除这项改动" onClick={() => E.dropCard(c.id)}>
              <X size={12} />
            </button>
          </div>
        )
      })}
    </>
  )
}
function CardBody({ c, label }: { c: Card; label: string }) {
  if (c.kind === 'remove')
    return (
      <>
        <Eraser size={12} />
        <span className="es-tt">{cardText(c, label)}</span>
      </>
    )
  if (c.kind === 'move')
    return (
      <>
        <Move size={12} />
        <span className="es-tt">
          {cardText(c, label)}"{label}"
        </span>
      </>
    )
  return (
    <>
      <b>"{label}"</b>
      {(c.kind === 'color' || (c.kind === 'text' && c.hex)) && <i className="es-sw" style={{ background: c.hex }} />}
      {c.kind === 'text' && <Type size={12} />}
      {c.ref?.url && <img className="es-rth" src={c.ref.url} alt="" />}
      <span className="es-tt">{cardText(c, label) || '（按参考图改）'}</span>
    </>
  )
}

const POP_W = 340
function Pop({ region, W, H }: { region: Region; W: number; H: number }) {
  const tab = useEdit((s) => s.tab)
  const editing = useEdit((s) => s.cards.find((c) => c.id === s.editing))
  const bodyH = tab === 'color' ? 196 : tab === 'extract' ? (E.layersModel() ? 166 : 118) : tab === 'move' ? 44 : tab === 'text' ? 84 : 44
  const b = region.box
  const full = bodyH + 20 + 42
  const fitsBelow = (b.y + b.h) * H + 14 + full <= H + 8
  const above = b.y * H >= full + 2 || !fitsBelow
  const left = Math.max(-60, Math.min(W - POP_W + 60, (b.x + b.w / 2) * W - POP_W / 2))
  const top = above ? Math.max(4, b.y * H - full - 10) : (b.y + b.h) * H + 14
  const k = (editing?.id || '') + region.id
  return (
    <div className={'es-pop es-cap ' + (above ? 'up' : 'down')} style={{ left, top, width: POP_W }} onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      {tab === 'edit' && <EditBox key={k} region={region} init={editing?.kind === 'edit' ? editing : undefined} />}
      {tab === 'text' && <TextBox key={k} region={region} init={editing?.kind === 'text' ? editing : undefined} />}
      {tab === 'color' && (
        <>
          <ColorPicker key={k} init={editing?.kind === 'color' ? editing.hex : undefined} onDone={(hex) => E.addColorCard(hex)} />
          <Acts />
        </>
      )}
      {tab === 'extract' && (
        <>
          <ExtractBox region={region} />
          <Acts />
        </>
      )}
    </div>
  )
}

function Acts({ lead, send }: { lead?: React.ReactNode; send?: React.ReactNode }) {
  const tab = useEdit((s) => s.tab)
  const items: { k: Tab | 'remove'; icon: React.ReactNode; tip: string }[] = [
    { k: 'color', icon: <Palette size={17} />, tip: '颜色：换成指定颜色' },
    { k: 'text', icon: <Type size={17} />, tip: '改字：把这里的文字改成新的，可以选文字颜色' },
    { k: 'extract', icon: <Focus size={17} />, tip: '提取：只留这个东西去掉背景（存成新版本）、单独存成一张新图，或拆成图层' },
    { k: 'remove', icon: <Eraser size={17} />, tip: '移除这个东西：从图里去掉它，自动补全背景（生成时扣费）' },
  ]
  return (
    <div className="es-acts" role="toolbar" aria-label="改法">
      {lead}
      {items.map((t) => (
        <button key={t.k} className={'es-ibtn' + (tab === t.k ? ' on' : '')} aria-pressed={t.k === 'remove' ? undefined : tab === t.k} title={t.tip} aria-label={t.tip} onClick={() => (t.k === 'remove' ? E.addRemoveCard() : E.setTab(tab === t.k ? 'edit' : t.k))}>
          {t.icon}
        </button>
      ))}
      <span className="es-grow" />
      {send}
    </div>
  )
}

function SendBtn({ on, title, onClick }: { on: boolean; title: string; onClick: () => void }) {
  return (
    <button className={'es-send' + (on ? ' on' : '')} aria-label={title} title={title} disabled={!on} onClick={onClick}>
      <ArrowUp size={18} />
    </button>
  )
}

function EditBox({ region, init }: { region: Region; init?: Card }) {
  const [text, setText] = useState(init?.text || '')
  const [ref, setRef] = useState<CardRef | undefined>(init?.ref)
  const [up, setUp] = useState(false)
  const file = useRef<HTMLInputElement | null>(null)
  const ta = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => {
    ta.current?.focus()
  }, [])
  const addRef = async (f: File | undefined) => {
    if (!f || !/^image\//.test(f.type)) return
    setUp(true)
    try {
      const a = await host.saveImage(f)
      setRef({ asset: a.id, name: f.name.slice(0, 40), url: URL.createObjectURL(f) })
    } catch {
      toast('这张图没放上，换一张试试')
    } finally {
      setUp(false)
    }
  }
  const send = () => {
    if (!E.addEditCard(text, ref)) ta.current?.focus()
  }
  return (
    <div className="es-edit">
      <textarea
        ref={ta}
        rows={2}
        maxLength={500}
        value={text}
        placeholder={`请描述对「${region.label}」进行的更改`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
        }}
        onPaste={(e) => {
          const f = Array.from(e.clipboardData.files).find((x) => /^image\//.test(x.type))
          if (f) {
            e.preventDefault()
            void addRef(f)
          }
        }}
      />
      <button className="es-close" aria-label="关闭" title="关闭（Esc）：还没加改动的框一起取消" onClick={() => void E.dismissPop()}>
        <X size={16} />
      </button>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void addRef(e.target.files?.[0]), (e.target.value = ''))} />
      <Acts
        lead={
          ref ? (
            <span className="es-refchip" title={ref.name}>
              {ref.url ? <img src={ref.url} alt="" /> : <ImagePlus size={13} />}
              <span>参考图</span>
              <button aria-label="去掉参考图" onClick={() => setRef(undefined)}>
                <X size={11} />
              </button>
            </span>
          ) : (
            <button className="es-ibtn" title="加一张参考图（例如「换成这件衣服」）" aria-label="加参考图" disabled={up} onClick={() => file.current?.click()}>
              {up ? <Loader2 size={16} className="spin" /> : <ImagePlus size={17} />}
            </button>
          )
        }
        send={<SendBtn on={!!(text.trim() || ref)} title="加进改动（回车）" onClick={send} />}
      />
    </div>
  )
}

const TEXT_DOTS = ['#FFFFFF', '#111111', '#E53935', '#1E63E9', '#F5C518']
function TextBox({ region, init }: { region: Region; init?: Card }) {
  const [text, setText] = useState(init?.text || '')
  const [hex, setHex] = useState<string | undefined>(init?.hex)
  const inp = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    inp.current?.focus()
  }, [])
  const send = () => {
    if (!E.addTextCard(text, hex)) inp.current?.focus()
  }
  const custom = !!hex && !TEXT_DOTS.includes(hex)
  return (
    <div className="es-edit es-textbox">
      <button className="es-close" aria-label="关闭" title="关闭（Esc）：还没加改动的框一起取消" onClick={() => void E.dismissPop()}>
        <X size={16} />
      </button>
      <div className="es-dots" role="radiogroup" aria-label="文字颜色">
        <button role="radio" aria-checked={!hex} className={'es-dot none' + (!hex ? ' on' : '')} title="颜色和原来一样" aria-label="颜色和原来一样" onClick={() => setHex(undefined)}>
          <Ban size={14} />
        </button>
        {TEXT_DOTS.map((c) => (
          <button key={c} role="radio" aria-checked={hex === c} className={'es-dot' + (hex === c ? ' on' : '')} style={{ background: c }} title={'文字改成' + c} aria-label={'文字颜色 ' + c} onClick={() => setHex(c)} />
        ))}
        <label className={'es-dot rainbow' + (custom ? ' on' : '')} title="自己挑颜色" style={custom ? { background: hex } : undefined}>
          <input type="color" aria-label="自己挑文字颜色" value={hex || '#ffffff'} onChange={(e) => setHex(e.target.value.toUpperCase())} />
        </label>
      </div>
      <input
        ref={inp}
        className="es-tin"
        maxLength={200}
        value={text}
        placeholder={textOf(region.label) ? `把"${textOf(region.label)}"改成…` : `「${region.label}」上的字改成…`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault()
            send()
          }
        }}
      />
      <Acts send={<SendBtn on={!!text.trim()} title="加进改动（回车）" onClick={send} />} />
    </div>
  )
}

function ExtractBox({ region }: { region: Region }) {
  const [pick, setPick] = useState<E.ExtractKind | ''>('')
  const [busy, setBusy] = useState(false)
  useEdit((s) => s.model + s.size + s.cur)
  const can = !!E.extractModel()
  const lm = E.layersModel()
  const pBg = E.extractPrice('bg').text
  const pCut = E.extractPrice('cut').text
  const pLy = lm ? E.extractPrice('layers').text : ''
  const go = async () => {
    if (!pick) return void E.dismissPop()
    setBusy(true)
    await E.extract(pick)
    setBusy(false)
  }
  if (!can && !lm) return <div className="es-note">现在不能提取（没有能出透明背景的模型）</div>
  const opt = (k: E.ExtractKind, icon: React.ReactNode, name: string, tip: string, sub: string) => (
    <button className={'es-opt' + (pick === k ? ' on' : '')} title={tip} onClick={() => setPick(pick === k ? '' : k)}>
      {icon}
      <span>{name}</span>
      <small>{sub}</small>
    </button>
  )
  const price = pick === 'bg' ? pBg : pick === 'cut' ? pCut : pick === 'layers' ? pLy : ''
  return (
    <div className="es-ext">
      {can && opt('bg', <ImageMinus size={15} />, '移除背景', `只留"${region.label}"，去掉背景，存成新版本`, `存成新版本 · ${pBg}`)}
      {can && opt('cut', <ScanLine size={15} />, '提取', `把"${region.label}"单独存成一张新图`, `另存新图 · ${pCut}`)}
      {lm && opt('layers', <Layers size={15} />, '拆图层', '把整张图拆成底图和每个元素各一层，放到图库里（按拆出的层数收费，一般 3～8 层）', `一般 3～8 层 · ${pLy}`)}
      <button className="es-done wide" disabled={busy || !pick} onClick={() => void go()}>
        {busy ? '开始提取…' : pick ? `完成 · ${price}${pick === 'layers' ? '（按层收费，一般 3～8 层）' : ''}` : '完成'}
      </button>
    </div>
  )
}

function History({ versions }: { versions: BoardNode[] }) {
  const cur = useEdit((s) => s.cur)
  const view = useEdit((s) => s.view)
  const gen = useEdit((s) => s.gen)
  return (
    <div className="es-hist" aria-label="历史版本">
      <div className="es-hl">历史版本</div>
      <div className="es-hlist">
        {versions.map((v, i) => (
          <Thumb key={v.id} n={v} on={view === 'cur' && cur === v.id} label={i === 0 ? '原图' : `版本 ${i + 1}`} onClick={() => E.showVersion(v.id)} />
        ))}
        {gen && <GenThumb on={view === 'gen'} />}
      </div>
    </div>
  )
}
function Thumb({ n, on, label, onClick }: { n: BoardNode; on: boolean; label: string; onClick: () => void }) {
  const { src } = useNodeSrc(n, false)
  return (
    <button className={'es-th pop-in' + (on ? ' on' : '')} style={{ height: thumbH(n) }} title={label} aria-label={label} onClick={onClick}>
      {src && <img src={src} alt="" draggable={false} />}
      <small>{label}</small>
    </button>
  )
}
function thumbH(n: Pick<BoardNode, 'natW' | 'natH'>): number {
  return Math.round(Math.max(60, Math.min(200, (144 * (n.natH || 1)) / Math.max(1, n.natW || 1))))
}
function useTick(on: boolean, ms = 400): number {
  const [t, setT] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const h = setInterval(() => setT(Date.now()), ms)
    return () => clearInterval(h)
  }, [on, ms])
  return t
}
function GenThumb({ on }: { on: boolean }) {
  const gen = useEdit((s) => s.gen)!
  const now = useTick(true)
  const n = useBoard((s) => s.nodes.find((x) => x.id === gen.base))
  const { src } = useNodeSrc(n || NO_NODE, false)
  return (
    <button className={'es-th gen pop-in' + (on ? ' on' : '')} style={{ height: n ? thumbH(n) : 120 }} title="正在生成" aria-label="正在生成" onClick={E.showGen}>
      {src && <img src={src} alt="" draggable={false} />}
      <span className="es-pct">{fakeProgress(now - gen.t0, gen.expect)}%</span>
    </button>
  )
}

function Bottom() {
  const cards = useEdit((s) => s.cards)
  const regions = useEdit((s) => s.regions)
  const whole = useEdit((s) => s.whole)
  const gen = useEdit((s) => s.gen)
  const err = useEdit((s) => s.genErr)
  useEdit((s) => s.model + s.size + s.cur + s.ratio)
  const inpaint = useEdit((s) => s.inpaint)
  const [setOpen, setSetOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const m = E.curModel()
  const size = E.curSize(m)
  const price = E.priceNow(m, size)
  const ratio = E.curRatio(m, size)
  const n = cards.length
  const can = !!m && (n > 0 || !!whole.trim() || !!ratio)
  const onlyRatio = !!ratio && !n && !whole.trim()
  const go = async () => {
    setSending(true)
    await E.apply()
    setSending(false)
  }
  return (
    <div className="es-bottom">
      <LayersBar />
      <div className="es-bar">
        {n > 0 && (
          <div className="es-chips">
            {cards.map((c) => {
              const r = regions.find((x) => x.id === c.rid)
              return (
                <span key={c.id} className={'es-chip pop-in' + (c.kind === 'remove' ? ' red' : '')}>
                  <button className="es-tagb" title="点一下重新编辑" onClick={() => E.editCard(c.id)}>
                    <CardBody c={c} label={r?.label || '所选区域'} />
                  </button>
                  <button className="es-x" aria-label="删除这项改动" onClick={() => E.dropCard(c.id)}>
                    <X size={12} />
                  </button>
                </span>
              )
            })}
          </div>
        )}
        {err && (
          <div className="es-err" role="alert">
            <b>{err[0]}</b>
            {err[1] && <span>{err[1]}</span>}
            <small>改动都还在，可以直接再点一次</small>
            <button aria-label="关掉提示" onClick={E.clearErr}>
              <X size={12} />
            </button>
          </div>
        )}
        <textarea
          rows={1}
          className="es-whole"
          value={whole}
          maxLength={1000}
          placeholder={n ? '还想怎么改整张图？（可不写）' : '你想改什么？先在图上点一个东西，或直接写整张图要怎么改'}
          onChange={(e) => E.setWhole(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (can && !gen && !sending) void go()
            }
          }}
        />
        <div className="es-brow">
          <span className="es-tipline">{m ? '' : '现在没有可以改图的模型'}</span>
          <button className="es-set" title="模型、清晰度、比例和局部重绘" onClick={() => setSetOpen(!setOpen)}>
            <Settings2 size={14} />
            <span>{m ? m.name : '设置'}</span>
          </button>
          {m && E.sizesOf(m).length > 1 && (
            <div className="es-pills" role="group" aria-label="清晰度">
              {E.sizesOf(m).map((x) => (
                  <button key={x} className={x === size ? 'on' : ''} aria-pressed={x === size} title={`${x} · ${E.priceNow(m, x).text}`} onClick={() => (x === size && window.matchMedia?.('(max-width: 560px)').matches ? setSetOpen((v) => !v) : E.setSize(x))}>
                    {x}
                  </button>
                ))}
            </div>
          )}
          {ratio && (
            <span className="es-rpill" title={`这次扩展到 ${ratio}（在设置里改回「原始」就跟原图）`}>
              {ratio}
              <button aria-label="比例改回原始" title="改回原始比例" onClick={() => E.setRatio('')}>
                <X size={11} />
              </button>
            </span>
          )}
          <button
            className={'es-itog' + (inpaint ? ' on' : '')}
            role="switch"
            aria-checked={inpaint}
            aria-label={INPAINT_TEXT.zh.name}
            title={`${INPAINT_TEXT.zh.tip}（点一下${inpaint ? '关闭' : '打开'}）`}
            onClick={() => E.setInpaint(!inpaint)}
          >
            <SquareDashed size={13} />
            <span>{INPAINT_TEXT.zh.name}</span>
          </button>
          {gen ? (
            <button className="es-apply busy" onClick={() => void E.cancelGen()} title="取消这次生成（已经开始的那次照常计费）">
              <Loader2 size={14} className="spin" />
              生成中… 取消
            </button>
          ) : (
            <button className="es-apply" disabled={!can || sending} onClick={() => void go()} title={can ? `${n ? `应用 ${n} 项更改，` : ''}${ratio ? `扩展到 ${ratio}，` : ''}按 ${m?.name} ${size} 出 1 张新图，扣 ${price.text}` : '先加一项改动'}>
              {n ? <CheckCheck size={15} /> : <Check size={15} />}
              {sending ? '提交中…' : onlyRatio ? `扩展到 ${ratio}` : '生成'}
              {price.text && <em>{price.text}</em>}
            </button>
          )}
        </div>
        {setOpen && <Settings close={() => setSetOpen(false)} />}
      </div>
    </div>
  )
}

export function EsSelect({ label, value, options, onChange }: { label: string; value: string; options: { value: string; text: string }[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const [act, setAct] = useState(0)
  const wrap = useRef<HTMLDivElement | null>(null)
  const btn = useRef<HTMLButtonElement | null>(null)
  const id = 'es-dd' + useId().replace(/:/g, '')
  const actRef = useRef(0)
  actRef.current = act
  const cur = Math.max(0, options.findIndex((o) => o.value === value))
  const show = () => {
    const r = btn.current?.getBoundingClientRect()
    const need = Math.min(options.length * 34 + 10, 260)
    if (r) setUp(window.innerHeight - r.bottom < need + 8 && r.top > window.innerHeight - r.bottom)
    setAct(cur)
    setOpen(true)
    btn.current?.focus()
  }
  const pick = (i: number) => {
    const o = options[i]
    if (o) onChange(o.value)
    setOpen(false)
    btn.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const h = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', h, true)
    return () => document.removeEventListener('pointerdown', h, true)
  }, [open])
  useEffect(() => {
    if (open) document.getElementById(`${id}-${act}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, act, id])
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => {
      const n = options.length
      if (e.key === 'ArrowDown') setAct((a) => Math.min(n - 1, a + 1))
      else if (e.key === 'ArrowUp') setAct((a) => Math.max(0, a - 1))
      else if (e.key === 'Home') setAct(0)
      else if (e.key === 'End') setAct(n - 1)
      else if (e.key === 'Enter' || e.key === ' ') pick(actRef.current)
      else if (e.key === 'Escape') {
        setOpen(false)
        btn.current?.focus()
      } else if (e.key === 'Tab') return setOpen(false)
      else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  })
  const key = (e: React.KeyboardEvent) => {
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault()
      show()
    }
  }
  return (
    <div className="es-dd" ref={wrap}>
      <button
        ref={btn}
        type="button"
        className={'es-ddbtn' + (open ? ' open' : '')}
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${act}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={key}
      >
        <span>{options[cur]?.text}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <ul className={'es-ddlist' + (up ? ' up' : '')} role="listbox" id={id} aria-label={label}>
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === cur}
              className={(i === cur ? 'on' : '') + (i === act ? ' act' : '')}
              onPointerEnter={() => setAct(i)}
              onClick={() => pick(i)}
            >
              <span>{o.text}</span>
              {i === cur && <Check size={14} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Settings({ close }: { close: () => void }) {
  useEdit((s) => s.model + s.size + s.ratio)
  const inpaint = useEdit((s) => s.inpaint)
  const list = E.editModels()
  const m = E.curModel()
  const size = E.curSize(m)
  const ratios = E.ratioChoices(m, size)
  const ratio = E.curRatio(m, size)
  const box = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const h = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node) && !(e.target as Element)?.closest?.('.es-set, .es-brow .es-pills button.on')) close()
    }
    document.addEventListener('pointerdown', h, true)
    return () => document.removeEventListener('pointerdown', h, true)
  }, [close])
  return (
    <div className="es-setpop pop-up" ref={box}>
      <div className="es-sl">模型</div>
      <div className="es-models">
        {list.map((x) => (
          <button key={x.name} className={x.name === m?.name ? 'on' : ''} onClick={() => E.setModel(x.name)}>
            {x.name}
          </button>
        ))}
      </div>
      <div className="es-sl">清晰度</div>
      <div className="es-sizes">
        {E.sizesOf(m).map((s) => (
          <button key={s} className={s === size ? 'on' : ''} onClick={() => E.setSize(s)}>
            <b>{s}</b>
            <small>{E.priceNow(m, s).text}</small>
          </button>
        ))}
      </div>
      {ratios.length > 0 && (
        <>
          <div className="es-sl">比例</div>
          <EsSelect label="比例" value={ratio} options={[{ value: '', text: '原始' }, ...ratios.map((r) => ({ value: r, text: r }))]} onChange={(v) => E.setRatio(v)} />
        </>
      )}
      <label className="es-inpaint">
        <input type="checkbox" role="switch" aria-label={INPAINT_TEXT.zh.name} checked={inpaint} onChange={(e) => E.setInpaint(e.target.checked)} />
        <span>
          <b>{INPAINT_TEXT.zh.name}</b>
          <small>{INPAINT_TEXT.zh.tip}</small>
        </span>
      </label>
      <div className="es-snote">{ratio ? `扩展到 ${ratio}：原画面不裁掉，四周自动补全` : '比例跟原图'}；每次「应用」出 1 张新图，本次扣 {E.priceNow(m, size).text}</div>
    </div>
  )
}

function jobText(j: E.Job): string {
  const what = j.kind === 'layers' ? '拆图层' : j.kind === 'bg' ? '移除背景' : `提取"${j.label}"`
  if (j.state === 'run') return `正在${what}…`
  if (j.state === 'done') return j.kind === 'layers' ? '已拆成图层，放在图库里了' : j.kind === 'bg' ? '已移除背景' : `已提取"${j.label}"`
  return `${what}没成功，可以再试一次`
}
function Jobs() {
  const jobs = useEdit((s) => s.jobs).filter((j) => j.kind !== 'layers')
  const now = useTick(jobs.length > 0, 1000)
  const shown = jobs.filter((j) => j.state === 'run' || now - j.t < 15000)
  if (!shown.length) return null
  const look = (id?: string) => {
    if (!id) return
    const n = useBoard.getState().nodes.find((x) => x.id === id)
    E.closeEdit()
    if (n) {
      select([n.id])
      panToBox(n, areaSize.w, areaSize.h)
    }
  }
  return (
    <div className="es-jobs">
      {shown.map((j) => (
        <div key={j.id} className={'es-job slide-in ' + j.state}>
          {j.state === 'run' ? <Loader2 size={14} className="spin" /> : j.state === 'done' ? <Check size={14} /> : <X size={14} />}
          <span>{jobText(j)}</span>
          {j.state === 'done' && (
            <button className="es-look" onClick={() => (j.kind === 'layers' ? openLayers(j.node) : look(j.node))}>
              {j.kind === 'layers' ? '查看图层' : '查看'}
            </button>
          )}
          {j.state !== 'run' && (
            <button className="es-x" aria-label="关掉" onClick={() => E.dropJob(j.id)}>
              <X size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

function Hint() {
  const hint = useEdit((s) => s.hint)
  const loading = useEdit((s) => s.det[s.cur] === 'loading')
  const failed = useEdit((s) => s.det[s.cur] === 'fail')
  if (!hint) return null
  return (
    <div className="es-hint fade-up" role="status">
      {loading && /识别|再认/.test(hint) && <Loader2 size={14} className="spin" />}
      <span>{hint}</span>
      {failed && /没认出/.test(hint) && (
        <button className="es-look" onClick={() => void E.redetect()}>
          重新识别
        </button>
      )}
    </div>
  )
}

