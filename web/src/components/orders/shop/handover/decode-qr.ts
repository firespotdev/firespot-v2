'use client'

interface DetectedCode {
  rawValue: string
}
interface QrDetector {
  detect: (source: HTMLVideoElement) => Promise<DetectedCode[]>
}
type DetectorClass = new (options: { formats: string[] }) => QrDetector

export type QrDecoder = (video: HTMLVideoElement) => Promise<string | null>

/** Longest side of the frame jsqr reads; smaller is faster on old phones. */
const MAX_SIDE = 640

/** The browser's own QR reader (Chrome, Edge, Android). */
function nativeDecoder(): QrDecoder | null {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null
  const Detector = (window as unknown as { BarcodeDetector: DetectorClass })
    .BarcodeDetector
  const detector = new Detector({ formats: ['qr_code'] })
  return async (video) => (await detector.detect(video))[0]?.rawValue ?? null
}

/** jsqr reading frames off a canvas, for browsers without one (Safari). */
async function jsqrDecoder(): Promise<QrDecoder> {
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  return async (video) => {
    if (!context || !video.videoWidth) return null
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    const frame = context.getImageData(0, 0, canvas.width, canvas.height)
    return jsQR(frame.data, frame.width, frame.height, {
      inversionAttempts: 'dontInvert',
    })?.data ?? null
  }
}

/** The best QR reader this browser has. */
export async function createQrDecoder(): Promise<QrDecoder> {
  try {
    const native = nativeDecoder()
    if (native) return native
  } catch {
    // Listed but unusable (no QR support); fall back.
  }
  return jsqrDecoder()
}
