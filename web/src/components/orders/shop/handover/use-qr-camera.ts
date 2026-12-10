'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createQrDecoder } from './decode-qr'

export type CameraState =
  | 'starting'
  | 'scanning'
  | 'blocked'
  | 'unsupported'
  | 'offline'

const SCAN_EVERY_MS = 300

/**
 * Opens the back camera and reads QR codes until `paused`. Calls onCode with
 * each new value; the caller pauses while it checks one.
 */
export function useQrCamera(onCode: (value: string) => void, paused: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [state, setState] = useState<CameraState>('starting')
  const [torch, setTorch] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let stopped = false
    const start = async () => {
      if (!navigator.onLine) return setState('offline')
      if (!navigator.mediaDevices?.getUserMedia) {
        return setState('unsupported')
      }
      setState('starting')
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        })
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play().catch(() => undefined)
        }
        setState('scanning')
      } catch {
        setState('blocked')
      }
    }
    void start()
    return () => {
      stopped = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [retry])

  useEffect(() => {
    if (state !== 'scanning' || paused) return
    let timer: number | undefined
    let cancelled = false
    void createQrDecoder().then((decode) => {
      if (cancelled) return
      let busy = false
      timer = window.setInterval(() => {
        const video = videoRef.current
        if (busy || !video || video.readyState < 2) return
        busy = true
        decode(video)
          .then((value) => {
            if (value) onCode(value)
          })
          .catch(() => undefined)
          .finally(() => {
            busy = false
          })
      }, SCAN_EVERY_MS)
    })
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [state, paused, onCode])

  useEffect(() => {
    const goneOffline = () => setState('offline')
    const backOnline = () => setRetry((n) => n + 1)
    window.addEventListener('offline', goneOffline)
    window.addEventListener('online', backOnline)
    return () => {
      window.removeEventListener('offline', goneOffline)
      window.removeEventListener('online', backOnline)
    }
  }, [])

  /** The flash, on phones whose camera allows it. */
  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    const next = !torch
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      })
      setTorch(next)
    } catch {
      // This camera has no flash.
    }
  }, [torch])

  return { videoRef, state, torch, toggleTorch, retry: () => setRetry((n) => n + 1) }
}
