// Everything you may want to change lives in this file: API address, models, prices, links.
import { setModelSource, type ModelMeta } from '../lib/site'
import type { Catalog, ChatModel, ImageModel } from '../lib/rules'

/** The API this page talks to. Built pages call it directly; `npm run dev` goes through the dev-server proxy. */
export const API_ORIGIN = 'https://api.cllapi.com'
export function apiBase(): string {
  const v = import.meta.env.VITE_API_BASE
  if (typeof v === 'string' && v) return v.replace(/\/+$/, '')
  return import.meta.env.DEV ? '' : API_ORIGIN
}

export const SITE_URL = 'https://cllapi.com'
/** Sign-up link (with referral code). */
export const REGISTER_URL = 'https://cllapi.com/register?aff=AYE6VPLLWKQ4'
export const PRICING_URL = 'https://cllapi.com/plaza/pricing.html'
export const REPO_URL = 'https://github.com/cllapi-oss/nano3-image-editor'

/** Prices in CNY per image; check the pricing page for the latest. */
export const MODELS: ImageModel[] = [
  { name: 'Nano-Banana-3', price: 0.15, prices: { '1K': 0.15, '2K': 0.15, '4K': 0.18 }, tiers: ['1K', '2K', '4K'], ref: 0, maxRef: 6, img: '' },
  { name: 'Nano-Banana-3-官转', price: 0.2, prices: { '1K': 0.2, '2K': 0.25, '4K': 0.35 }, tiers: ['1K', '2K', '4K'], ref: 0, maxRef: 14, img: '' },
  // Split into layers: billed per returned layer (background counts as one), usually 3-8 layers.
  { name: 'Nano-Banana-3-Layers', price: 0.1, prices: { '1K': 0.1, '2K': 0.1, '4K': 0.15 }, tiers: ['1K', '2K', '4K'], ref: 0, maxRef: 1, img: '', layers: true, lflat: true },
  { name: 'Nano-Banana-3-Layers-官转', price: 0.2, prices: { '1K': 0.2, '2K': 0.25, '4K': 0.35 }, tiers: ['1K', '2K', '4K'], ref: 0, maxRef: 1, img: '', layers: true, lflat: true },
]
/** Vision chat models used once per picture to find objects (tried in order). */
export const DETECT: ChatModel[] = [
  { name: 'gemini-3.8-flash', gids: [], inp: 0, out: 0, vision: true },
  { name: 'gemini-4-hydrogen', gids: [], inp: 0, out: 0, vision: true },
]
const EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh']
const META: Record<string, ModelMeta> = {
  'Nano-Banana-3': { tiers: ['1K', '2K', '4K'], bg: true },
  'Nano-Banana-3-官转': {
    tiers: ['1K', '2K', '4K'],
    bg: true,
    autoRef: 1,
    maxRef: 14,
    ratios: ['1:1', '2:3', '3:2', '1:4', '4:1', '3:4', '4:3', '4:5', '5:4', '1:8', '8:1', '9:16', '16:9', '21:9'],
  },
  'Nano-Banana-3-Layers': { tiers: ['1K', '2K', '4K'], layers: true, lflat: true, maxRef: 1 },
  'Nano-Banana-3-Layers-官转': { tiers: ['1K', '2K', '4K'], layers: true, lflat: true, maxRef: 1 },
  'gemini-3.8-flash': { chat: true, vision: true, efforts: EFFORTS },
  'gemini-4-hydrogen': { chat: true, vision: true, efforts: EFFORTS },
}
setModelSource({ all: () => META, img: () => '' })

export const MAIN_MODEL = 'Nano-Banana-3'
export const BACKUP_MODEL = 'Nano-Banana-3-官转'
/** Split into layers: the main line first; after a failure, offer the official line (costs more, never automatic). */
export const LAYERS_MODEL = 'Nano-Banana-3-Layers'
export const LAYERS_BACKUP = 'Nano-Banana-3-Layers-官转'

export function catalog(): Catalog {
  return { image: MODELS, video: [], chat: DETECT }
}

/** Max total size of reference images in one request. */
export const REF_LIMIT = 10 * 1024 * 1024
export const IMAGE_TIMEOUT_MS = 600_000
