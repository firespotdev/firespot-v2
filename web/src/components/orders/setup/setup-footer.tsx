import type { ReactNode } from 'react'

/** The white bar pinned to the bottom of a setup step. */
export function SetupFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 w-full bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0px_-1px_1px_0px_#00000014]">
      {children}
    </div>
  )
}
