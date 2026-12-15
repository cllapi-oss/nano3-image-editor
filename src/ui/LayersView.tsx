// Split into layers: the layers as a tilted 3D stack (spacing slider, 3D / flat, drag to turn),
// with a list on the left — download one layer, or all of them as one zip.
// The 3D display is shared with the editor (ui/Layers3D); the data here is the layers stored on the picture.
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { Download, Layers, Loader2, X } from 'lucide-react'
import { host } from '../host'
import { useBoard } from '../doc/store'
import type { BoardNode, LayerFile } from '../doc/types'
import { useEdit } from '../edit/store'
import { toast } from '../app/toast'
import { useT } from '../shell/i18n'
import { makeZip } from '../lib/zip'
import { POSE0, PoseControls, LayerStage, LayerPlane } from './Layers3D'
import type { Pose } from './Layers3D'

interface LyState {
  id: string | null
  pose: Pose
  hover: number | null
}
export const useLayers = create<LyState>(() => ({ id: null, pose: { ...POSE0 }, hover: null }))
const setPose = (p: Partial<Pose>) => useLayers.setState((s) => ({ pose: { ...s.pose, ...p } }))
const setHover = (i: number | null) => useLayers.getState().hover !== i && useLayers.setState({ hover: i })

export function openLayers(id?: string | null): void {
  if (id) useLayers.setState({ id, pose: { ...POSE0 }, hover: null })
}
export function closeLayers(): void {
  if (useLayers.getState().id) useLayers.setState({ id: null, hover: null })
}
// the editor closed while the view was open inside it: close the view too (don't pop it up again over the list)
useEdit.subscribe((s, prev) => {
  if (prev.open && !s.open) closeLayers()
})

/** The node that holds the layers: the picture itself, or the first picture its version chain started from. */
export function holder(id: string | null, nodes: BoardNode[]): BoardNode | undefined {
  let n = id ? nodes.find((x) => x.id === id) : undefined
  for (let i = 0; n && !n.lay?.length && (n.snap?.edit?.root || n.er) && i < 50; i++) {
    const root = n.snap?.edit?.root || n.er // er = local crop / colour versions point back to their picture
    n = nodes.find((x) => x.id === root)
  }
  return n?.lay?.length ? n : undefined
}

/** File name of one layer: nano3-layers-<time>-01-background.png */
export function layerName(n: BoardNode, i: number, l: LayerFile, bg: string): string {
  const t = new Date(n.createdAt || Date.now()).toISOString().slice(0, 19).replace(/[-:T]/g, '')
  const raw = (i === 0 ? bg : l.name || '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return `nano3-layers-${t}-${String(i + 1).padStart(2, '0')}${raw ? '-' + raw : ''}.png`
}

function save(blob: Blob, name: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

/** A layer's picture as an object URL ('' while loading, or when only a link came back: the page's security policy would block showing it). */
function useLayerSrc(asset?: string): string {
  const [src, setSrc] = useState('')
  useEffect(() => {
    setSrc('')
    if (!asset) return
    let url = ''
    let live = true
    void host
      .loadImage(asset)
      .then((b) => {
        if (!live) return
        url = URL.createObjectURL(b)
        setSrc(url)
      })
      .catch(() => {})
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [asset])
  return src
}

/** Top-right button in the editor: shown when the picture being edited came from a split. */
export function LayersEntry() {
  const t = useT()
  const cur = useEdit((s) => s.cur)
  const nodes = useBoard((s) => s.nodes)
  const n = holder(cur, nodes)
  if (!n) return null
  return (
    <button className="es-ghost" title={t.layersTitle} onClick={() => openLayers(n.id)}>
      <Layers size={17} />
      <span>
        {t.layers} {n.lay!.length}
      </span>
    </button>
  )
}

export function LayersView() {
  const t = useT()
  const id = useLayers((s) => s.id)
  const pose = useLayers((s) => s.pose)
  const hover = useLayers((s) => s.hover)
  const nodes = useBoard((s) => s.nodes)
  const inEditor = useEdit((s) => !!s.open)
  const n = holder(id, nodes)
  useEffect(() => {
    if (id && !n) closeLayers() // the picture was deleted
  }, [id, n])
  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopImmediatePropagation()
      closeLayers()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [id])
  if (!n) return null
  const lay = n.lay!
  const label = (i: number) => (i === 0 ? t.layerBg : `${t.lyLayer} ${i}`)
  return (
    <div className={'lv' + (inEditor ? '' : ' lv-out')} role="dialog" aria-label={t.layersTitle}>
      <div className="lv-top">
        <div className="lv-title">
          <Layers size={16} />
          <span>
            {t.layersTitle} · {lay.length}
          </span>
        </div>
        <button className="lv-x" aria-label={t.close} title={t.close + ' (Esc)'} onClick={closeLayers}>
          <X size={18} />
        </button>
      </div>
      <div className="lv-main">
        <div className="lv-list" aria-label={t.layersTitle} onPointerLeave={() => setHover(null)}>
          <ZipAll n={n} />
          {lay
            .map((l, i) => ({ l, i }))
            .reverse()
            .map(({ l, i }) => (
              <Row key={i} n={n} l={l} i={i} name={label(i)} on={hover === i} />
            ))}
        </div>
        <LayerStage pose={pose} setPose={setPose} aspect={(n.natW || n.width || 1) / Math.max(1, n.natH || n.height || 1)}>
          {lay.map((l, i) => (
            <Plane key={i} l={l} i={i} count={lay.length} pose={pose} alt={label(i)} hi={hover === i} dim={hover !== null && hover !== i} />
          ))}
        </LayerStage>
      </div>
      <PoseControls pose={pose} setPose={setPose} words={{ spacing: t.lySpacing, d3: t.ly3d, flat: t.lyFlat }} />
    </div>
  )
}

function Plane({ l, i, count, pose, alt, hi, dim }: { l: LayerFile; i: number; count: number; pose: Pose; alt: string; hi: boolean; dim: boolean }) {
  const src = useLayerSrc(l.asset)
  return <LayerPlane id={String(i)} i={i} count={count} pose={pose} src={src} alt={alt} hi={hi} dim={dim} />
}

function Row({ n, l, i, name, on }: { n: BoardNode; l: LayerFile; i: number; name: string; on: boolean }) {
  const t = useT()
  const src = useLayerSrc(l.asset)
  const one = async () => {
    if (!l.asset) return l.url ? void window.open(l.url, '_blank', 'noopener') : undefined
    const b = await host.loadImage(l.asset).catch(() => null)
    if (b) save(b, layerName(n, i, l, t.layerBg))
  }
  return (
    <div className={'lv-row' + (on ? ' on' : '')} onPointerEnter={() => setHover(i)} data-row={i}>
      <div className="lv-rh">
        <div className="lv-th">{src && <img src={src} alt="" draggable={false} />}</div>
        <div className="lv-nm">
          <b>{name}</b>
          <small title={l.asset ? l.name : t.layerLink}>{l.asset ? (i === 0 ? '' : l.name || '') : t.layerLink}</small>
        </div>
        <button className="lv-ib" title={l.asset ? t.layerDl : t.layerLink} aria-label={`${t.layerDl} ${name}`} onClick={() => void one()}>
          <Download size={15} />
        </button>
      </div>
    </div>
  )
}

function ZipAll({ n }: { n: BoardNode }) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const lay = n.lay!
  const all = async () => {
    setBusy(true)
    try {
      const files: { name: string; blob: Blob }[] = []
      for (let i = 0; i < lay.length; i++) {
        const l = lay[i]
        const b = l.asset ? await host.loadImage(l.asset).catch(() => null) : null
        if (b) files.push({ name: layerName(n, i, l, t.layerBg), blob: b })
      }
      if (!files.length) return toast(t.layerLink)
      save(await makeZip(files), layerName(n, 0, lay[0], '').replace(/-01\.png$/, '.zip'))
      if (files.length < lay.length) toast(t.lyMiss)
    } catch {
      toast(t.lyMiss)
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className="lv-all" disabled={busy} onClick={() => void all()}>
      {busy ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
      <span>{busy ? t.lyBusy : `${t.layersZip} · ${lay.length}`}</span>
    </button>
  )
}
