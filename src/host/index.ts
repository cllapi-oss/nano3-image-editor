// Local "host": images live in the browser (IndexedDB); the only network peer is the API in shell/config.ts.
import type { ChatModel } from '../lib/rules'
import type { ChatEndpoint, SavedAsset } from './types'
import { newId } from './runtime'
import { getBlob, putBlob } from '../shell/db'
import { apiBase } from '../shell/config'
import { useKey } from '../shell/key'

async function sizeOf(blob: Blob): Promise<{ width: number; height: number }> {
  try {
    const bmp = await createImageBitmap(blob)
    const r = { width: bmp.width, height: bmp.height }
    bmp.close()
    return r
  } catch {
    throw new Error('cannot decode image')
  }
}

export const host = {
  async saveImage(blob: Blob): Promise<SavedAsset> {
    const id = newId('a')
    const { width, height } = await sizeOf(blob)
    await putBlob(id, blob)
    return { id, mime: blob.type || 'image/png', width, height }
  },
  async loadImage(id: string): Promise<Blob> {
    const b = await getBlob(id)
    if (!b) throw new Error('missing image')
    return b
  },
  chat: {
    async open(_m: ChatModel): Promise<ChatEndpoint> {
      void _m
      const apiKey = useKey.getState().key
      if (!apiKey) throw new Error('no key')
      return { name: 'api', baseURL: apiBase() + '/v1', apiKey }
    },
  },
}
