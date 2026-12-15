// Calls POST /v1/images/generations once. The key is only ever sent to apiBase().
import { host } from '../host'
import type { ErrPair } from '../lib/errors'
import type { GenSnapshot } from '../doc/types'
import { IMAGE_TIMEOUT_MS, REF_LIMIT, apiBase } from './config'
import { useKey } from './key'

/** One layer of a split: the file, or (if it could not be fetched) its link; name / index as the API returns them. */
export interface LayerOut {
  blob?: Blob
  url?: string
  name?: string
  layer?: number
}
export type GenOut = { ok: true; blob: Blob; taskId?: string; layers?: LayerOut[] } | { ok: false; error: ErrPair; status: number }

function toDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(r.error)
    r.readAsDataURL(b)
  })
}
async function reencode(b: Blob, type: 'image/png' | 'image/jpeg', scale = 1): Promise<Blob> {
  const bmp = await createImageBitmap(b)
  const w = Math.max(1, Math.round(bmp.width * scale))
  const h = Math.max(1, Math.round(bmp.height * scale))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  if (type === 'image/jpeg') {
    g.fillStyle = '#fff'
    g.fillRect(0, 0, w, h)
  }
  g.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const out = await new Promise<Blob | null>((res) => c.toBlob(res, type, 0.9))
  if (!out) throw new Error('encode failed')
  return out
}
/** PNG / JPEG only; total under the limit (largest pictures shrink first, silently). */
export async function prepareRefs(blobs: Blob[], limit = REF_LIMIT): Promise<Blob[]> {
  const out: Blob[] = []
  for (const b of blobs) out.push(/^image\/(png|jpeg)$/.test(b.type) ? b : await reencode(b, 'image/png'))
  const total = () => out.reduce((s, b) => s + b.size, 0)
  for (let round = 0; round < 24 && total() > limit; round++) {
    const i = out.reduce((bi, b, k) => (b.size > out[bi].size ? k : bi), 0)
    const k = out[i].type === 'image/jpeg' ? Math.max(0.3, Math.min(0.85, Math.sqrt(limit / total()) * 0.95)) : 1
    out[i] = await reencode(out[i], 'image/jpeg', k)
  }
  return out
}

function b64Blob(b64: string): Blob {
  const s = atob(b64)
  const u = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i)
  const type = u[0] === 0x89 ? 'image/png' : u[0] === 0xff ? 'image/jpeg' : u[0] === 0x52 ? 'image/webp' : 'image/png'
  return new Blob([u], { type })
}

/** Turns an HTTP failure into a short title + hint. */
export function errOf(status: number, j: unknown): ErrPair {
  const e = j && typeof j === 'object' ? (j as { error?: unknown; message?: unknown }) : {}
  const raw = e.error && typeof e.error === 'object' ? (e.error as { message?: unknown }).message : e.error ?? e.message
  const msg = typeof raw === 'string' ? raw.slice(0, 160) : ''
  if (status === 401) return ['密钥不对或已失效', '检查粘贴的 cllapi 密钥是否完整，或在 cllapi 控制台新建一把']
  if (status === 402 || /余额|insufficient|quota|balance/i.test(msg)) return ['余额不足', '去 cllapi 充值后再试']
  if (status === 403) return ['这把密钥不能用这个模型', msg || '在 cllapi 控制台新建一把密钥再试']
  if (status === 429) return ['太忙了', '稍等一下再试']
  if (status === 0) return ['连不上接口', '检查网络；自己部署的页面要确认接口允许跨站调用']
  return [`没改成（${status}）`, msg || '可以再试一次']
}

async function post(body: Record<string, unknown>, key: string, signal: AbortSignal): Promise<{ st: number; j: unknown }> {
  try {
    const r = await fetch(apiBase() + '/v1/images/generations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
      signal,
    })
    let j: unknown = null
    try {
      j = await r.json()
    } catch {
      j = null
    }
    return { st: r.status, j }
  } catch (e) {
    if (signal.aborted) throw e
    return { st: 0, j: null }
  }
}

export async function generate(snap: GenSnapshot, signal?: AbortSignal): Promise<GenOut> {
  const key = useKey.getState().key
  if (!key) return { ok: false, error: ['还没粘贴密钥', '在右上角粘贴 cllapi 密钥后再试'], status: -1 }
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), IMAGE_TIMEOUT_MS)
  const stop = () => ctl.abort()
  signal?.addEventListener('abort', stop)
  try {
    const blobs = await Promise.all(snap.refAssets.map((a) => host.loadImage(a)))
    const refs = await prepareRefs(snap.layers ? blobs.slice(0, 1) : blobs)
    if (snap.layers) return await splitLayers(snap, refs, key, ctl.signal)
    const body: Record<string, unknown> = {
      model: snap.model,
      prompt: snap.prompt.trim(),
      n: 1,
      image_size: snap.size || '1K',
      aspect_ratio: snap.ratio,
      response_format: 'b64_json',
    }
    if (snap.bg) {
      body.background = 'transparent'
      body.output_format = 'png'
    }
    if (refs.length) body.image = await Promise.all(refs.map(toDataUrl))
    let x = await post(body, key, ctl.signal)
    // A 400 with pictures attached: resend once with plain PNG copies (rejected requests are not charged).
    if (x.st === 400 && refs.length && !/余额|insufficient|quota|balance|rate|limit|敏感|content/i.test(JSON.stringify(x.j || ''))) {
      const std = await Promise.all(refs.map((b) => reencode(b, 'image/png').catch(() => b)))
      const again = await prepareRefs(std)
      x = await post({ ...body, image: await Promise.all(again.map(toDataUrl)) }, key, ctl.signal)
    }
    const j = (x.j || {}) as { data?: { b64_json?: string; url?: string }[]; task_id?: string; error?: unknown }
    const d = Array.isArray(j.data) ? j.data[0] : undefined
    if (x.st !== 200 || j.error || !d || !(d.b64_json || d.url)) return { ok: false, error: errOf(x.st === 200 ? 500 : x.st, x.j), status: x.st }
    if (d.b64_json) return { ok: true, blob: b64Blob(d.b64_json), taskId: j.task_id }
    const r = await fetch(d.url!).catch(() => null)
    const blob = r && r.ok ? await r.blob() : null
    if (!blob) return { ok: false, error: ['图片没取回来', '任务号 ' + (j.task_id || '') + '，可以在 cllapi 控制台「日志」里下载'], status: 200 }
    return { ok: true, blob, taskId: j.task_id }
  } catch (e) {
    if (signal?.aborted) return { ok: false, error: ['已取消', ''], status: -2 }
    if (ctl.signal.aborted) return { ok: false, error: ['等太久了', '10 分钟没出结果，可以再试一次'], status: -3 }
    return { ok: false, error: ['没交上去', e instanceof Error ? e.message : '再试一次'], status: -4 }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

/** Split into layers: one picture in, a background plus one transparent PNG per element out (links). No ratio / count. */
async function splitLayers(snap: GenSnapshot, refs: Blob[], key: string, signal: AbortSignal): Promise<GenOut> {
  const body: Record<string, unknown> = { model: snap.model, prompt: snap.prompt.trim(), image_size: snap.size || '1K', response_format: 'url' }
  if (refs.length) body.image = [await toDataUrl(refs[0])]
  const x = await post(body, key, signal)
  const j = (x.j || {}) as { data?: { b64_json?: string; url?: string; name?: unknown; layer?: unknown }[]; task_id?: string; error?: unknown }
  const data = Array.isArray(j.data) ? j.data.filter((d) => d && (d.b64_json || d.url)) : []
  if (x.st !== 200 || j.error || !data.length) return { ok: false, error: errOf(x.st === 200 ? 500 : x.st, x.j), status: x.st }
  const layers: LayerOut[] = []
  for (const d of data) {
    const blob = d.b64_json ? b64Blob(d.b64_json) : await fetchLink(d.url!, signal)
    layers.push({ blob, url: d.url, name: typeof d.name === 'string' ? d.name : undefined, layer: typeof d.layer === 'number' ? d.layer : undefined })
  }
  // The picture shown in the list: the background, or the first layer that did come back (the split is already paid for).
  const first = layers.find((l) => l.blob)
  if (!first) return { ok: false, error: ['图层没取回来', '任务号 ' + (j.task_id || '') + '，可以在 cllapi 控制台「日志」里下载'], status: 200 }
  return { ok: true, blob: first.blob!, taskId: j.task_id, layers }
}
/** Fetches a returned link. On a cllapi.com page, /img/ links are tried on the page's own site first. */
async function fetchLink(u: string, signal: AbortSignal): Promise<Blob | undefined> {
  const tries = [u]
  try {
    const x = new URL(u)
    if (/(^|\.)cllapi\.com$/.test(location.hostname) && /(^|\.)cllapi\.com$/.test(x.hostname) && x.origin !== location.origin && /^\/img\//.test(x.pathname)) tries.unshift(x.pathname + x.search)
  } catch {
    /* keep the link as is */
  }
  for (const t of tries) {
    const r = await fetch(t, { signal }).catch(() => null)
    if (r && r.ok && /^image\//.test(r.headers.get('content-type') || 'image/')) {
      const b = await r.blob()
      if (b.size) return b
    }
    if (signal.aborted) break
  }
  return undefined
}

/** Checks the key without spending anything. */
export async function checkKey(key: string): Promise<'ok' | 'bad' | 'net'> {
  try {
    const r = await fetch(apiBase() + '/v1/models', { headers: { Authorization: 'Bearer ' + key } })
    return r.ok ? 'ok' : r.status === 401 || r.status === 403 ? 'bad' : 'net'
  } catch {
    return 'net'
  }
}
