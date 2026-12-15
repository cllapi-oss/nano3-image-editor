// Split into layers: a simple list of the layers with a download button each, plus "download all" as one zip.
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { Download, Layers, X } from 'lucide-react'
import { host } from '../host'
import { useBoard } from '../doc/store'
import type { BoardNode, LayerFile } from '../doc/types'
import { useEdit } from '../edit/store'
import { toast } from '../app/toast'
import { useT } from '../shell/i18n'
import { makeZip } from '../shell/zip'

const useLayers = create<{ id: string | null }>(() => ({ id: null }))

export function openLayers(id?: string): void {
  if (id) useLayers.setState({ id })
}
export function closeLayers(): void {
  useLayers.setState({ id: null })
}

/** The node that holds the layers: the picture itself, or the first picture its version chain started from. */
function holder(id: string | null, nodes: BoardNode[]): BoardNode | undefined {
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

function Thumb({ l }: { l: LayerFile }) {
  const t = useT()
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!l.asset) return // link only: the page's security policy would block showing it; offer the link instead
    let url = ''
    let live = true
    void host
      .loadImage(l.asset)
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
  }, [l.asset, l.url])
  if (!l.asset) return <div className="nx-ly-pic nx-ly-miss">{l.url ? t.layerLink : ''}</div>
  return <div className="nx-ly-pic">{src ? <img src={src} alt="" /> : null}</div>
}

export function LayersView() {
  const t = useT()
  const id = useLayers((s) => s.id)
  const nodes = useBoard((s) => s.nodes)
  const [busy, setBusy] = useState(false)
  const n = holder(id, nodes)
  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), closeLayers())
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [id])
  if (!n) return null
  const lay = n.lay!
  const one = async (i: number) => {
    const l = lay[i]
    if (!l.asset) return l.url ? void window.open(l.url, '_blank', 'noopener') : undefined
    const b = await host.loadImage(l.asset).catch(() => null)
    if (b) save(b, layerName(n, i, l, t.layerBg))
  }
  const all = async () => {
    setBusy(true)
    try {
      const files: { name: string; blob: Blob }[] = []
      for (let i = 0; i < lay.length; i++) {
        const l = lay[i]
        const b = l.asset ? await host.loadImage(l.asset).catch(() => null) : null
        if (b) files.push({ name: layerName(n, i, l, t.layerBg), blob: b })
      }
      if (!files.length) return
      save(await makeZip(files), layerName(n, 0, lay[0], '').replace(/-01\.png$/, '.zip'))
      if (files.length < lay.length) toast(t.layerLink)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="nx-ly" role="dialog" aria-label={t.layersTitle} onClick={closeLayers}>
      <div className="nx-ly-box" onClick={(e) => e.stopPropagation()}>
        <div className="nx-ly-head">
          <b>
            {t.layersTitle} · {lay.length}
          </b>
          <button className="nx-ly-all" disabled={busy} onClick={() => void all()}>
            <Download size={15} /> {t.layersZip}
          </button>
          <button className="nx-icon" onClick={closeLayers} title={t.close} aria-label={t.close}>
            <X size={16} />
          </button>
        </div>
        <p className="nx-ly-hint">{t.layersHint}</p>
        <div className="nx-ly-grid">
          {lay.map((l, i) => (
            <div key={i} className="nx-ly-item">
              <Thumb l={l} />
              <div className="nx-meta">
                <span title={l.name}>
                  {i + 1}. {i === 0 ? t.layerBg : l.name || ''}
                </span>
                <button className="nx-icon" onClick={() => void one(i)} title={l.asset ? t.layerDl : t.layerLink} aria-label={t.layerDl}>
                  <Download size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
