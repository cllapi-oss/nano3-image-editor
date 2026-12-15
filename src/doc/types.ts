// The editor's document: a list of images (versions and extracted pieces) plus running jobs.
import type { SavedObj } from '../edit/logic'
import type { InpaintSnap } from '../edit/inpaint'
import type { ErrPair } from '../lib/errors'
import type { Expand } from '../lib/rules'

export type NodeKind = 'image'
export type NodeOrigin = 'gen' | 'upload' | 'crop'

export interface GenSnapshot {
  kind: NodeKind
  model: string
  prompt: string
  ratio: string
  size?: string
  refAssets: string[]
  refNodes: (string | null)[]
  bg?: boolean
  layers?: { max: number; text: boolean }
  tool?: { kind: 'outpaint'; expand: Expand }
  edit?: { root: string; n: number }
  ed?: string // which editor step made it (edit / inpaint / expand / remove background / cut out / layers)
  inpaint?: InpaintSnap
}

export interface BoardNode {
  id: string
  kind: NodeKind
  asset: string
  url?: string
  exp?: number
  pid?: string
  mime: string
  natW: number
  natH: number
  x: number
  y: number
  width: number
  height: number
  zIndex: number
  origin: NodeOrigin
  createdAt: number
  title?: string
  snap?: GenSnapshot
  price?: number
  sources?: string[]
  hidden?: boolean
  det?: SavedObj[]
  er?: string
  /** split into layers: every layer saved in the browser (layer 1 = background = this node's own picture); url = could not be fetched, link only */
  lay?: LayerFile[]
}
export interface LayerFile {
  asset?: string
  url?: string
  name?: string
}

export interface PendingCard {
  id: string
  kind: NodeKind
  status: 'running' | 'failed'
  t0: number
  snap: GenSnapshot
  sources: string[]
  price: number
  error?: ErrPair
  title?: string
}
