import { useEffect, useRef } from 'react'

/** Starts a receipt's download once, when it opened from "Download receipt". */
export function useDownloadOnOpen(wanted: boolean, ready: boolean, download: () => Promise<void>) {
  const started = useRef(false)
  useEffect(() => {
    if (!wanted || !ready || started.current) return
    started.current = true
    void download()
  }, [wanted, ready, download])
}
