
export interface ModelMeta {
  img?: string
  efforts?: string[]
  defaultEffort?: string
  tiers?: string[]
  desc?: string
  tag?: string
  isNew?: number
  pin?: number
  ratios?: string[]
  ratioOff?: Record<string, string[]>
  autoRef?: number | boolean
  maxRef?: number
  refTotalMB?: number
  gz?: number
  bg?: boolean
  gif?: boolean
  layers?: boolean
  lflat?: boolean
  cutout?: boolean
  tool?: string
  audio?: string
  units?: Record<string, number>
  tok?: number
  video?: boolean
  simple?: boolean
  ff?: boolean
  res?: string[]
  durs?: number[]
  plays?: ('i2v' | 'flf' | 't2v' | 'ref' | 'v2v')[]
  refImgs?: number
  refVideoSec?: number
  refVideoMinSec?: number
  durRange?: [number, number]
  durStep?: number
  sound?: boolean
  voices?: { id: string; name: string }[]
  dialogue?: boolean
  marks?: boolean
  versions?: { id: string; name: string }[]
  autoRatio?: boolean
  chat?: boolean
  vision?: boolean
  api?: string
  title?: string
  maker?: string
}

export interface ModelSourceLike {
  all(): Record<string, ModelMeta>
  img(name: string): string
}

let source: ModelSourceLike = { all: () => ({}), img: () => '' }
export function setModelSource(s: ModelSourceLike): void {
  source = s
}

export function siteModels(): Record<string, ModelMeta> {
  return source.all() || {}
}

export function metaOf(name: string): ModelMeta {
  return siteModels()[name] || {}
}

export function modelImg(name: string): string {
  return source.img(name)
}
