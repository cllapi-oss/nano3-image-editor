// Minimal host types used by the editor.
export interface Money {
  prefix: string
  suffix: string
  digits?: number
}
export interface Brand {
  chatName: string
  siteName: string
  logo: string | null
  logoText: string
  chatMark: string
  showBalance: boolean
  logName: string
  money?: Money
  balanceWord?: string
  scriptChat?: string[]
  defaultChat?: string
  lines?: boolean
}
export interface Caps {
  video: boolean
  audio: boolean
  inbox: boolean
  serverGen: boolean
  serverCanvas: boolean
  tools?: boolean
  cutout?: boolean
}
export interface ChatEndpoint {
  name: string
  baseURL: string
  apiKey: string
  headers?: Record<string, string>
  fetch?: typeof fetch
  model?: unknown
  providerOptions?: Record<string, unknown>
}
export interface SavedAsset {
  id: string
  mime: string
  width: number
  height: number
  expires?: number
}
export class LoginRequired extends Error {}
