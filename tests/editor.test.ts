import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/host', () => ({
  host: {
    loadImage: async (id: string) => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, id.length])], { type: 'image/png' }),
    saveImage: async () => ({ id: 'a1', mime: 'image/png', width: 10, height: 10 }),
    chat: { open: async () => ({ name: 'api', baseURL: '/v1', apiKey: 'test-key' }) },
  },
}))

import { LAYERS_BACKUP, LAYERS_MODEL, MODELS, catalog } from '../src/shell/config'
import { autoOK, bgNow, ratiosOf, imageTotal, priceText } from '../src/lib/rules'
import { crc32, makeZip } from '../src/lib/zip'
import { submitImages } from '../src/doc/runner'
import { useBoard } from '../src/doc/store'
import { errOf, generate } from '../src/shell/api'
import { setKey } from '../src/shell/key'
import { runDetect } from '../src/edit/detectRun'
import { detectModels } from '../src/edit/detect'
import { buildPrompt, parseObjectsStrict } from '../src/edit/logic'

afterEach(() => (vi.unstubAllGlobals(), vi.restoreAllMocks()))

describe('models', () => {
  it('the two Nano Banana 3 models, plus the two split-into-layers lines', () => {
    expect(catalog().image.map((m) => m.name)).toEqual(['Nano-Banana-3', 'Nano-Banana-3-官转', 'Nano-Banana-3-Layers', 'Nano-Banana-3-Layers-官转'])
    expect(catalog().image.filter((m) => m.layers && m.lflat)).toHaveLength(2)
    expect(LAYERS_MODEL).toBe('Nano-Banana-3-Layers')
    expect(LAYERS_BACKUP).toBe('Nano-Banana-3-Layers-官转')
  })
  it('split into layers: priced per layer (main line ¥0.10 / ¥0.10 / ¥0.15, official ¥0.20 / ¥0.25 / ¥0.35), no 8K', () => {
    const [lm, lb] = [MODELS[2], MODELS[3]]
    const per = (m: typeof lm, size: string) => imageTotal(m, { model: m.name, size, ratio: 'auto', count: 1 }, 1)
    expect([per(lm, '1K'), per(lm, '2K'), per(lm, '4K')]).toEqual([0.1, 0.1, 0.15])
    expect([per(lb, '1K'), per(lb, '2K'), per(lb, '4K')]).toEqual([0.2, 0.25, 0.35])
    expect(lm.tiers).not.toContain('8K')
    expect(priceText(lm)).toBe('¥0.10～¥0.15 / 层')
  })
  it('main line: 7 ratios, no auto; official line: auto + 14 ratios; both transparent', () => {
    expect(ratiosOf('Nano-Banana-3')).toHaveLength(7)
    expect(autoOK('Nano-Banana-3', 2)).toBe(false)
    expect(autoOK('Nano-Banana-3-官转', 2)).toBe(true)
    expect(ratiosOf('Nano-Banana-3-官转')).toHaveLength(14)
    expect(bgNow('Nano-Banana-3', '2K') && bgNow('Nano-Banana-3-官转', '4K')).toBe(true)
  })
  it('prices', () => {
    expect(imageTotal(MODELS[0], { model: MODELS[0].name, size: '4K', ratio: '1:1', count: 1 }, 2)).toBe(0.18)
    expect(imageTotal(MODELS[1], { model: MODELS[1].name, size: '2K', ratio: 'auto', count: 1 }, 3)).toBe(0.25)
  })
  it('object finder tries the two cheap vision models in order', () => {
    expect(detectModels().map((m) => m.name)).toEqual(['gemini-3.8-flash', 'gemini-4-hydrogen'])
  })
})

describe('api', () => {
  it('maps errors', () => {
    expect(errOf(401, null)[0]).toMatch(/密钥/)
    expect(errOf(400, { error: { message: 'insufficient balance' } })[0]).toBe('余额不足')
    expect(errOf(500, { error: { message: 'x' } })).toEqual(['没改成（500）', 'x'])
  })
  it('sends one request with key, refs and transparent flag; returns the picture', async () => {
    setKey('test-key', false)
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(JSON.stringify({ task_id: 'T1', data: [{ b64_json: btoa('\x89PNGxx') }] }), { status: 200 })
    })
    const r = await generate({ kind: 'image', model: 'Nano-Banana-3', prompt: ' p ', ratio: '1:1', size: '2K', bg: true, refAssets: ['a', 'bb'], refNodes: [null, null] })
    expect(r.ok).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toMatch(/\/v1\/images\/generations$/)
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer test-key')
    const body = JSON.parse(String(calls[0].init.body))
    expect(body).toMatchObject({ model: 'Nano-Banana-3', prompt: 'p', n: 1, image_size: '2K', aspect_ratio: '1:1', response_format: 'b64_json', background: 'transparent', output_format: 'png' })
    expect(body.image).toHaveLength(2)
    expect(String(body.image[0])).toMatch(/^data:image\/png;base64,/)
  })
  it('split into layers: one picture, links back, every layer fetched; a layer that cannot be fetched keeps its link', async () => {
    setKey('test-key', false)
    const posts: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (/generations$/.test(url)) {
        posts.push(JSON.parse(String(init!.body)))
        return new Response(JSON.stringify({ task_id: 'L1', data: [{ url: 'https://api.cllapi.com/mock/0.png', name: 'background' }, { url: 'https://api.cllapi.com/mock/1.png', name: 'cup' }, { url: 'https://api.cllapi.com/mock/bad.png', name: 'logo' }] }), { status: 200 })
      }
      if (/bad/.test(url)) return new Response('', { status: 404 })
      return new Response(new Uint8Array([0x89, 0x50]), { status: 200, headers: { 'Content-Type': 'image/png' } })
    })
    const r = await generate({ kind: 'image', model: 'Nano-Banana-3-Layers', prompt: '', ratio: 'auto', size: '2K', refAssets: ['a', 'bb'], refNodes: [null, null], layers: { max: 30, text: false } })
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ model: 'Nano-Banana-3-Layers', image_size: '2K', response_format: 'url' })
    expect(posts[0]).not.toHaveProperty('aspect_ratio')
    expect(posts[0]).not.toHaveProperty('n')
    expect(posts[0]).not.toHaveProperty('max_images')
    expect(posts[0].image).toHaveLength(1)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.layers!.map((l) => [!!l.blob, l.url, l.name])).toEqual([
      [true, 'https://api.cllapi.com/mock/0.png', 'background'],
      [true, 'https://api.cllapi.com/mock/1.png', 'cup'],
      [false, 'https://api.cllapi.com/mock/bad.png', 'logo'],
    ])
  })
  it('split into layers: background link fails, the split is still kept (paid for) using the first layer that came back', async () => {
    setKey('test-key', false)
    vi.stubGlobal('fetch', async (url: string) => {
      if (/generations$/.test(url)) return new Response(JSON.stringify({ data: [{ url: 'https://api.cllapi.com/mock/bad.png' }, { url: 'https://api.cllapi.com/mock/1.png' }] }), { status: 200 })
      if (/bad/.test(url)) return new Response('', { status: 404 })
      return new Response(new Uint8Array([0x89, 0x50]), { status: 200, headers: { 'Content-Type': 'image/png' } })
    })
    const r = await generate({ kind: 'image', model: 'Nano-Banana-3-Layers', prompt: '', ratio: 'auto', size: '1K', refAssets: ['a'], refNodes: [null], layers: { max: 30, text: false } })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.layers![0].url).toBe('https://api.cllapi.com/mock/bad.png')
    expect(r.blob).toBe(r.layers![1].blob)
  })
  it('split into layers: lands one picture that carries every layer, priced per layer', async () => {
    setKey('test-key', false)
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ data: [{ b64_json: btoa('PNG0') }, { b64_json: btoa('PNG1') }, { b64_json: btoa('PNG2') }] }), { status: 200 }))
    useBoard.setState({ nodes: [], pending: [] })
    const [pid] = await submitImages({ snap: { kind: 'image', model: 'Nano-Banana-3-Layers', prompt: '', ratio: 'auto', size: '1K', refAssets: ['a'], refNodes: [null], layers: { max: 30, text: false } }, count: 1, model: MODELS[2], sources: [] })
    for (let i = 0; i < 50 && !useBoard.getState().nodes.length; i++) await new Promise((r) => setTimeout(r, 10))
    const n = useBoard.getState().nodes.find((x) => x.pid === pid)!
    expect(n.lay).toHaveLength(3)
    expect(n.lay!.every((l) => l.asset)).toBe(true)
    expect(n.price).toBeCloseTo(0.3)
    expect(useBoard.getState().pending).toHaveLength(0)
  })
  it('no key: nothing is sent', async () => {
    setKey('', false)
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    const r = await generate({ kind: 'image', model: 'Nano-Banana-3', prompt: 'p', ratio: '1:1', refAssets: [], refNodes: [] })
    expect(r.ok).toBe(false)
    expect(f).not.toHaveBeenCalled()
  })
  it('object finder: one non-streaming vision call', async () => {
    let sent: Record<string, unknown> = {}
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body))
      return new Response(JSON.stringify({ choices: [{ message: { content: '[{"label":"杯子","box_2d":[0,0,500,500]}]' } }] }))
    })
    const text = await runDetect({ name: 'api', baseURL: '/v1', apiKey: 'test-key' }, 'gemini-3.8-flash', 'find', 'data:image/jpeg;base64,AA', 'none')
    expect(sent).toMatchObject({ model: 'gemini-3.8-flash', stream: false, reasoning_effort: 'none' })
    expect(parseObjectsStrict(text)?.[0].label).toBe('杯子')
  })
})

describe('editor logic', () => {
  it('builds a prompt from a colour card', () => {
    const p = buildPrompt([{ id: 'c1', rid: 'r1', kind: 'color', hex: '#ff0000' }], [{ id: 'r1', label: '杯子', box: { x: 0.1, y: 0.1, w: 0.3, h: 0.3 } }], '')
    expect(p.annot).toBe(true)
    expect(p.prompt).toMatch(/杯子/)
  })
})

describe('zip', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926')
  })
  it('stores every file with its name and size; ends with the directory', async () => {
    const z = new Uint8Array(await (await makeZip([{ name: '01-背景.png', blob: new Blob([new Uint8Array([1, 2, 3])]) }, { name: 'b.png', blob: new Blob([new Uint8Array([4, 5])]) }])).arrayBuffer())
    const v = new DataView(z.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    const end = z.length - 22
    expect(v.getUint32(end, true)).toBe(0x06054b50)
    expect(v.getUint16(end + 10, true)).toBe(2)
    const cd = v.getUint32(end + 16, true)
    expect(v.getUint32(cd, true)).toBe(0x02014b50)
    const nameLen = v.getUint16(26, true)
    expect(new TextDecoder().decode(z.slice(30, 30 + nameLen))).toBe('01-背景.png')
    expect(Array.from(z.slice(30 + nameLen, 33 + nameLen))).toEqual([1, 2, 3])
    expect(v.getUint32(14, true)).toBe(crc32(new Uint8Array([1, 2, 3])))
  })
})

describe('layers: 3D view', () => {
  it('tilted stack, spacing slider, 3D / flat, list from top layer to background with download all', async () => {
    const { createElement } = await import('react')
    const { createRoot } = await import('react-dom/client')
    const { act } = await import('react')
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const u1 = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    const u2 = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const LV = await import('../src/ui/LayersView')
    const lay = [{ asset: 'b0' }, { asset: 'b1', name: 'cup' }, { url: 'https://api.cllapi.com/mock/2.png', name: 'text' }]
    useBoard.setState({ nodes: [{ id: 'n1', kind: 'image', asset: 'a1', x: 0, y: 0, width: 300, height: 200, natW: 1500, natH: 1000, mime: 'image/png', zIndex: 1, origin: 'gen', createdAt: 1, lay }] } as never)
    LV.openLayers('n1')
    const box = document.createElement('div')
    document.body.appendChild(box)
    const root = createRoot(box)
    await act(async () => root.render(createElement(LV.LayersView)))
    const zs = () => [...box.querySelectorAll<HTMLElement>('.lv-plane')].map((p) => p.style.transform)
    expect(zs()).toEqual(['translateZ(-60px)', 'translateZ(0px)', 'translateZ(60px)'])
    expect(box.querySelector('.lv')!.className).toContain('lv-out') // opened from the list: fixed over the page
    expect([...box.querySelectorAll('.lv-row')].map((r) => r.getAttribute('data-row'))).toEqual(['2', '1', '0'])
    expect(box.querySelector('.lv-all')).toBeTruthy()
    await act(async () => LV.useLayers.setState((s) => ({ pose: { ...s.pose, spacing: 100 } })))
    expect(zs()).toEqual(['translateZ(-100px)', 'translateZ(0px)', 'translateZ(100px)'])
    const flat = [...box.querySelectorAll('button')].find((b) => b.textContent === '平面' || b.textContent === 'Flat')!
    await act(async () => flat.click())
    expect(zs()).toEqual(['translateZ(0px)', 'translateZ(0px)', 'translateZ(0px)'])
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(box.querySelector('.lv')).toBeNull()
    await act(async () => root.unmount())
    box.remove()
    u1.mockRestore()
    u2.mockRestore()
  })
})
