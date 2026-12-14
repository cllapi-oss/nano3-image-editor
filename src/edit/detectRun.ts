// One non-streaming vision chat call used to find objects in the picture.
import type { ChatEndpoint } from '../host/types'
import { toastFor } from '../app/toast'
import { useLang } from '../shell/i18n'

export async function runDetect(ep: ChatEndpoint, model: string, prompt: string, dataUrl: string, effort: string, signal?: AbortSignal): Promise<string> {
  const body: Record<string, unknown> = {
    model,
    stream: false,
    temperature: 0.2,
    max_tokens: 1500,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }] }],
  }
  if (effort) body.reasoning_effort = effort
  const r = await fetch(ep.baseURL + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ep.apiKey },
    body: JSON.stringify(body),
    signal,
  })
  if (r.status === 401 || r.status === 403) {
    toastFor(useLang.getState().lang === 'en' ? 'Your cllapi key was rejected: check it is complete, or create a new one in the cllapi console' : '密钥不对或已失效：检查粘贴的 cllapi 密钥是否完整，或在 cllapi 控制台新建一把', 6000)
  }
  if (!r.ok) throw new Error('HTTP ' + r.status)
  const j = (await r.json()) as { choices?: { message?: { content?: unknown } }[] }
  const c = j.choices?.[0]?.message?.content
  if (typeof c === 'string') return c
  if (Array.isArray(c)) return c.map((p) => (p && typeof p === 'object' && 'text' in p ? String((p as { text: unknown }).text) : '')).join('')
  return ''
}
