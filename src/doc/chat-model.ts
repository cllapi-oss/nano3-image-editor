import { metaOf } from '../lib/site'
export function effortsOf(name: string): string[] {
  return metaOf(name).efforts || []
}
