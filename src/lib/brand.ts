import type { Brand, Caps, Money } from '../host/types'

const DEFAULT_BRAND: Brand = {
  chatName: 'AI 助手',
  siteName: '',
  logo: null,
  logoText: '',
  chatMark: 'chat',
  showBalance: false,
  logName: '生成记录',
}
const DEFAULT_CAPS: Caps = { video: false, audio: false, inbox: false, serverGen: false, serverCanvas: false }

let curBrand: Brand = DEFAULT_BRAND
let curCaps: Caps = DEFAULT_CAPS

export function setBrand(b: Brand): void {
  curBrand = b
}
export function setCaps(c: Caps): void {
  curCaps = c
}
export function brand(): Brand {
  return curBrand
}
export function caps(): Caps {
  return curCaps
}

export function money(v: string, unit?: Money): string {
  const m = unit || curBrand.money
  return m ? m.prefix + v + m.suffix : '¥' + v
}
export function balanceWord(): string {
  return curBrand.balanceWord || '余额'
}
export function scriptChatNames(): string[] {
  return curBrand.scriptChat || []
}
export function defaultChatName(): string {
  return curBrand.defaultChat || ''
}
export function linesOn(): boolean {
  return curBrand.lines !== false
}
