import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/host', () => ({
  host: {
    loadImage: async (id: string) => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, id.length])], { type: 'image/png' }),
    saveImage: async () => ({ id: 'a1', mime: 'image/png', width: 10, height: 10 }),
    chat: { open: async () => ({ name: 'api', baseURL: '/v1', apiKey: 'test-key' }) },
  },
}))

import { MODELS, catalog } from '../src/shell/config'
import { autoOK, bgNow, ratiosOf, imageTotal } from '../src/lib/rules'
import { errOf, generate } from '../src/shell/api'
import { setKey } from '../src/shell/key'
import { runDetect } from '../src/edit/detectRun'
import { detectModels } from '../src/edit/detect'
import { buildPrompt, parseObjectsStrict } from '../src/edit/logic'

afterEach(() => vi.unstubAllGlobals())

describe('models', () => {
  it('only the two Nano Banana 3 models', () => {
    expect(catalog().image.map((m) => m.name)).toEqual(['Nano-Banana-3', 'Nano-Banana-3-官转'])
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
