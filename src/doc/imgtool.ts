// Out-of-frame expansion uses a separate model and is not part of this editor.
import type { Expand, ImageModel, ToolKind, ToolReq } from '../lib/rules'
import type { BoardNode } from './types'

export function toolModel(_kind: ToolKind): ImageModel | undefined {
  void _kind
  return undefined
}
export function toolShown(): boolean {
  return false
}
export function outpaintBlock(_n: BoardNode): string {
  void _n
  return '不支持往外扩图，可以在设置里选比例'
}
export function expandBad(_e: Expand): string {
  void _e
  return ''
}
export function expandOut(w: number, h: number, e: Expand): { w: number; h: number } {
  return { w: Math.round(w * (1 + e.left + e.right)), h: Math.round(h * (1 + e.top + e.bottom)) }
}
export function toolPrice(_m: ImageModel, _t: ToolReq): number {
  void _m
  void _t
  return 0
}
