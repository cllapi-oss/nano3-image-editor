import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Github, ImagePlus, KeyRound, Layers, Loader2, Trash2, X } from 'lucide-react'
import { useBoard, loadDoc, removeNodes, dropPending } from '../doc/store'
import type { BoardNode } from '../doc/types'
import { useNodeSrc } from '../doc/media'
import { makeNodeId, maxZ } from '../doc/core'
import { host } from '../host'
import { useToast, toast } from '../app/toast'
import { useEdit } from '../edit/store'
import * as E from '../edit/store'
import { delBlob } from './db'
import { BACKUP_MODEL, LAYERS_BACKUP, LAYERS_MODEL, MAIN_MODEL, PRICING_URL, REGISTER_URL, REPO_URL, SITE_URL } from './config'
import { LayersView, openLayers } from '../ui/LayersView'
import { useKey, setKey, clearKey } from './key'
import { checkKey } from './api'
import { toggleLang, useLang, useT } from './i18n'

const EditStudio = lazy(() => import('../ui/EditStudio').then((m) => ({ default: m.EditStudio })))

const isRoot = (n: BoardNode) => !n.hidden && n.kind === 'image' && !n.snap?.edit?.root && !n.er

export function App() {
  const t = useT()
  const ready = useBoard((s) => s.ready)
  const open = useEdit((s) => s.open)
  useEffect(() => {
    void loadDoc()
  }, [])
  // paste an image anywhere while the editor is closed
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (useEdit.getState().open) return
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'))
      if (f) {
        e.preventDefault()
        void addFiles([f])
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])
  return (
    <div className="nx">
      <header className="nx-top">
        <div className="nx-brand">
          <b>{t.title}</b>
          <span>{t.tagline}</span>
        </div>
        <div className="nx-tr">
          <KeyBox />
          <a className="nx-cta" href={REGISTER_URL} target="_blank" rel="noopener">
            {t.noKey}
          </a>
          <a className="nx-link" href={PRICING_URL} target="_blank" rel="noopener">
            {t.pricing}
          </a>
          <button className="nx-link" onClick={toggleLang}>
            {t.lang}
          </button>
        </div>
      </header>
      <p className="nx-tip">{t.keyTip}</p>
      <main className="nx-main">{ready ? <Gallery /> : <Loader2 className="nx-spin" />}</main>
      <footer className="nx-foot">
        <span>
          Powered by <a href={SITE_URL} target="_blank" rel="noopener">cllapi.com</a> · {t.footer}
        </span>
        <span>{t.notGoogle}</span>
        <a href={REPO_URL} target="_blank" rel="noopener" className="nx-gh">
          <Github size={14} /> GitHub
        </a>
      </footer>
      {open && (
        <Suspense fallback={null}>
          <EditStudio />
          <div className="nx-backups">
            <BackupBar />
            <LayersBackup />
          </div>
        </Suspense>
      )}
      {!open && <LayersView />}
      <Toasts />
    </div>
  )
}

function KeyBox() {
  const t = useT()
  const { key, remember } = useKey()
  const [v, setV] = useState(key)
  const [state, setState] = useState<'' | 'ok' | 'bad' | 'net' | 'busy'>('')
  useEffect(() => setV(key), [key])
  const save = async (val: string, rem = remember) => {
    setKey(val, rem)
    if (val.trim()) {
      const det = useEdit.getState().det
      useEdit.setState({ det: Object.fromEntries(Object.entries(det).filter(([, d]) => d !== 'fail')) })
      const st = useEdit.getState()
      if (st.open && !st.det[st.cur]) void E.ensureDetect(st.cur)
    }
    if (!val.trim()) return setState('')
    setState('busy')
    setState(await checkKey(val.trim()))
  }
  return (
    <div className={'nx-key ' + state}>
      <KeyRound size={15} />
      <input
        id="nx-key"
        name="nano3-api-key"
        type="text"
        className="nx-secret"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        data-lpignore="true"
        data-1p-ignore="true"
        data-bwignore="true"
        data-form-type="other"
        spellCheck={false}
        placeholder={t.keyPh}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v.trim() !== key && void save(v)}
        onKeyDown={(e) => e.key === 'Enter' && void save(v)}
      />
      <label title={t.remember}>
        <input type="checkbox" checked={remember} onChange={(e) => void save(v, e.target.checked)} /> {t.remember}
      </label>
      {key && (
        <button
          className="nx-link"
          onClick={() => {
            clearKey()
            setState('')
          }}
        >
          {t.clear}
        </button>
      )}
      {state === 'busy' && <Loader2 size={14} className="nx-spin" />}
      {state === 'ok' && <span className="nx-ok">{t.keyOk}</span>}
      {state === 'bad' && <span className="nx-bad">{t.keyBad}</span>}
      {state === 'net' && <span className="nx-bad">{t.keyNet}</span>}
    </div>
  )
}

async function addFiles(files: File[]): Promise<void> {
  let last = ''
  for (const f of files) {
    if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(f.type)) continue
    try {
      const a = await host.saveImage(f)
      const s = useBoard.getState()
      const node: BoardNode = {
        id: makeNodeId(),
        kind: 'image',
        asset: a.id,
        mime: a.mime,
        natW: a.width,
        natH: a.height,
        x: 0,
        y: 0,
        width: 320,
        height: Math.round((320 * a.height) / Math.max(1, a.width)),
        zIndex: maxZ(s.nodes) + 1,
        origin: 'upload',
        createdAt: Date.now(),
      }
      useBoard.setState((st) => ({ nodes: [...st.nodes, node] }))
      last = node.id
    } catch {
      toast('这张图没放上，换一张试试')
    }
  }
  if (last && files.length === 1) openEditor(last)
}

function openEditor(id: string): void {
  if (!useKey.getState().key) toast(useLang.getState().lang === 'en' ? 'Paste your cllapi key (top right) to find objects and generate; crop and colour adjust work without it' : '粘贴 cllapi 密钥后才能自动认物体和生成；裁剪、调色不用密钥')
  E.openEdit(id)
}

function Gallery() {
  const t = useT()
  const nodes = useBoard((s) => s.nodes)
  const pending = useBoard((s) => s.pending)
  const selected = useBoard((s) => s.selected)
  const roots = useMemo(() => nodes.filter(isRoot).sort((a, b) => b.createdAt - a.createdAt), [nodes])
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const running = pending.filter((p) => !p.snap.edit && !useEdit.getState().open)
  return (
    <>
      <div
        className={'nx-drop' + (over ? ' over' : '')}
        onClick={() => input.current?.click()}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          void addFiles([...e.dataTransfer.files])
        }}
      >
        <ImagePlus size={28} />
        <b>{t.drop}</b>
        <span>{t.dropSub}</span>
        <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => (void addFiles([...(e.target.files || [])]), (e.target.value = ''))} />
      </div>
      <div className="nx-grid">
        {running.map((p) => (
          <div key={p.id} className="nx-card run">
            <div className="nx-ph">{p.status === 'failed' ? <span title={p.error?.join('：')}>{t.failed}</span> : <Loader2 className="nx-spin" />}</div>
            {p.status === 'failed' && (
              <div className="nx-meta">
                <span>{p.error?.[0]}</span>
                <button className="nx-icon" onClick={() => dropPending(p.id)} title={t.del} aria-label={t.del}>
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        ))}
        {roots.map((n) => (
          <Card key={n.id} root={n} nodes={nodes} hot={selected.includes(n.id)} />
        ))}
      </div>
    </>
  )
}

function Card({ root, nodes, hot }: { root: BoardNode; nodes: BoardNode[]; hot: boolean }) {
  const t = useT()
  const versions = E.versionsOf(root.id, nodes)
  const last = versions[versions.length - 1] || root
  const { src } = useNodeSrc(last, false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (hot) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [hot])
  const del = async () => {
    if (!window.confirm(t.delAsk)) return
    const ids = versions.map((v) => v.id)
    removeNodes(ids)
    for (const v of versions) {
      if (v.asset) void delBlob(v.asset).catch(() => {})
      for (const l of v.lay || []) if (l.asset && l.asset !== v.asset) void delBlob(l.asset).catch(() => {})
    }
  }
  return (
    <div ref={ref} className={'nx-card' + (hot ? ' hot' : '')}>
      <button className="nx-pic" onClick={() => openEditor(last.id)} title={t.open}>
        {src ? <img src={src} alt="" /> : <div className="nx-ph" />}
      </button>
      <div className="nx-meta">
        <span>
          {last.natW}×{last.natH}
          {versions.length > 1 ? ` · ${versions.length}` : ''}
        </span>
        {root.lay?.length ? (
          <button className="nx-lyb" onClick={() => openLayers(root.id)} title={t.layersTitle}>
            <Layers size={13} /> {t.layers} {root.lay.length}
          </button>
        ) : null}
        <button className="nx-icon" onClick={del} title={t.del} aria-label={t.del}>
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  )
}

/** After a failure on the main line, offer the official line (costs more, so never automatic). */
function BackupBar() {
  const t = useT()
  const err = useEdit((s) => s.genErr)
  const st = useEdit()
  const fail = useBoard((s) => s.lastFail)
  const m = E.curModel()
  if (!err || !fail || !m || m.name !== MAIN_MODEL || fail.snap.model !== MAIN_MODEL) return null
  if (st.crop || st.adj || st.gen || !/^没改成/.test(err[0])) return null
  const isBg = !!fail.snap.bg && fail.snap.refAssets.length === 1
  const isEdit = !fail.snap.bg && !!fail.snap.edit && (st.cards.length > 0 || !!st.whole.trim() || !!st.ratio)
  if (!isBg && !isEdit) return null
  return (
    <button
      className="nx-backup"
      onClick={() => {
        E.setModel(BACKUP_MODEL)
        E.clearErr()
        void (isBg ? E.extract('bg') : E.apply())
      }}
    >
      {t.backup}
    </button>
  )
}

/** After a split into layers failed on the main line, offer the official line (costs more per layer, so never automatic). */
function LayersBackup() {
  const t = useT()
  const st = useEdit()
  const pending = useBoard((s) => s.pending)
  const [busy, setBusy] = useState(false)
  const job = [...st.jobs].reverse().find((j) => j.kind === 'layers')
  if (!job || job.state !== 'fail' || st.crop || st.adj || st.gen) return null
  const p = pending.find((x) => x.id === job.pid)
  // only for the picture that failed, and only when the main line itself failed (not key / balance problems)
  if (!p || p.snap.model !== LAYERS_MODEL || !p.sources.includes(st.cur) || !/^没改成/.test(p.error?.[0] || '')) return null
  return (
    <button
      className="nx-backup"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        const ok = await E.extract('layers', { model: LAYERS_BACKUP })
        setBusy(false)
        if (!ok) return
        E.dropJob(job.id)
        dropPending(p.id)
      }}
    >
      {t.layersBackup}
    </button>
  )
}

function Toasts() {
  const items = useToast((s) => s.items)
  if (!items.length) return null
  return (
    <div className="nx-toasts" role="status">
      {items.map((x) => (
        <div key={x.id} className="nx-toast">
          {x.text}
        </div>
      ))}
    </div>
  )
}
