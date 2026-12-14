import { host } from '../host'
import { useSession } from '../app/session'
import { effortsOf } from '../doc/chat-model'
import type { ChatModel } from '../lib/rules'
import { parseObjectsStrict, type Obj } from './logic'

export const DETECT_MODELS = ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon']
export const DETECT_TIMEOUT_MS = 25_000
export const DETECT_MAX_TRIES = 6
export function detectModels(list?: ChatModel[]): ChatModel[] {
  const chat = list ?? useSession.getState().catalog?.chat ?? []
  const out: ChatModel[] = []
  for (const n of DETECT_MODELS) {
    const m = chat.find((x) => x.name === n)
    if (m) out.push(m)
  }
  const rest = chat.filter((x) => x.vision && !out.includes(x))
  const rank = (n: string) => (/^gemini-/i.test(n) ? 0 : /^gpt-/i.test(n) ? 1 : 2)
  rest.sort((a, b) => rank(a.name) - rank(b.name))
  return [...out, ...rest].slice(0, DETECT_MAX_TRIES)
}
export function detectModel(list?: ChatModel[]): ChatModel | undefined {
  return detectModels(list)[0]
}

export const DETECT_PROMPT = [
  '找出这张图里所有主要的、可以单独修改的物体：人物身上的衣服、包、鞋、帽子、首饰要分开列；家具、植物、建筑部件、天空、地面、饰品等也算。',
  '画面里的文字也要认：每一块文字（标题、标语、商标上的字、价格、包装上的字等，一行或挨在一起的几行算一块）都单独列成一个物体，label 写成「文字：原文」，原文照图里的语言和写法照抄，超过 20 个字只写前 20 个字，例如 {"label":"文字：Summer Sale"}。',
  '物体和文字块加起来最多 12 个，按面积从大到小。',
  '只回 JSON 数组，不要任何解释，不要 markdown。格式：[{"label":"中文名称（2～6 个字）或 文字：原文","box_2d":[ymin,xmin,ymax,xmax]}]，坐标按 0～1000 归一化。',
].join('\n')

export async function smallDataUrl(blob: Blob, max = 1024): Promise<string> {
  const u = URL.createObjectURL(blob)
  try {
    const im = new Image()
    im.src = u
    await im.decode()
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight, 1))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(im.naturalWidth * k))
    c.height = Math.max(1, Math.round(im.naturalHeight * k))
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.drawImage(im, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(u)
  }
}

export async function detectObjects(blob: Blob, signal?: AbortSignal, onTry?: (model: string, i: number) => void): Promise<Obj[] | null> {
  const list = detectModels()
  if (!list.length) return null
  let dataUrl: string
  let run: typeof import('./detectRun')
  try {
    ;[dataUrl, run] = await Promise.all([smallDataUrl(blob), import('./detectRun')])
  } catch {
    return null
  }
  return detectLoop(
    list,
    async (m, sig) => {
      const ep = await host.chat.open(m)
      if (sig.aborted) throw new Error('aborted')
      const ef = effortsOf(m.name)
      const eff = ef.includes('none') ? 'none' : ef.includes('low') ? 'low' : ''
      return run.runDetect(ep, m.name, DETECT_PROMPT, dataUrl, eff, sig)
    },
    signal,
    onTry,
  )
}
export async function detectLoop(
  list: ChatModel[],
  ask: (m: ChatModel, signal: AbortSignal) => Promise<string>,
  signal?: AbortSignal,
  onTry?: (model: string, i: number) => void,
  timeoutMs = DETECT_TIMEOUT_MS,
): Promise<Obj[] | null> {
  let empty = false
  for (let i = 0; i < list.length; i++) {
    if (signal?.aborted) return null
    const m = list[i]
    onTry?.(m.name, i)
    const ac = new AbortController()
    const stop = () => ac.abort()
    signal?.addEventListener('abort', stop)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const timeout = new Promise<never>((_, rej) => {
        timer = setTimeout(() => {
          ac.abort()
          rej(new Error('timeout'))
        }, timeoutMs)
      })
      const text = await Promise.race([ask(m, ac.signal), timeout])
      const got = parseObjectsStrict(text)
      if (got && got.length) return got
      if (got) empty = true
    } catch {
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }
  }
  return empty ? [] : null
}
