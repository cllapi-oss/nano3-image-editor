import type { BoardNode } from './types'
import { newId } from '../host/runtime'

export function makeNodeId(): string {
  return newId('n')
}
export function maxZ(nodes: BoardNode[]): number {
  return nodes.reduce((m, n) => Math.max(m, n.zIndex || 0), 0)
}
export function placeNear(n: Pick<BoardNode, 'x' | 'y' | 'width'>, _others: unknown[], sizes: { width: number; height: number }[]): { x: number; y: number; width: number; height: number }[] {
  void _others
  return sizes.map((s, i) => ({ x: n.x + n.width + 40 * (i + 1), y: n.y, width: s.width, height: s.height }))
}
