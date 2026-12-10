'use client'

import { useCallback } from 'react'
import { useDrawerStore } from '@/services/drawer'
import type { DrawerConfig } from '@/services/drawer/interface'

/**
 * Opens a drawer in place of whatever drawer is showing, so order drawers
 * never pile up. A drawer that needs a way back gets its own back button.
 */
export function useSwapDrawer() {
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const closeAllDrawers = useDrawerStore((state) => state.closeAllDrawers)
  return useCallback(
    (config: DrawerConfig) => {
      closeAllDrawers()
      openDrawer(config)
    },
    [closeAllDrawers, openDrawer],
  )
}
