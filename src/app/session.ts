import { create } from 'zustand'
import type { Catalog } from '../lib/rules'
import { catalog } from '../shell/config'

export const useSession = create<{ catalog: Catalog | null }>(() => ({ catalog: catalog() }))
export function whenCatalog(): Promise<Catalog> {
  return Promise.resolve(useSession.getState().catalog!)
}
