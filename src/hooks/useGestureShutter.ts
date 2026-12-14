import { type RefObject, useEffect, useRef, useState } from 'react'
import {
  DEFAULT_MIN_VICTORY_SCORE,
  VictoryHoldTracker,
  hasVictoryGesture,
} from '../gestureShutter'

export type GestureShutterStatus = 'idle' | 'loading' | 'ready' | 'error'

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm'
const GESTURE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task'
const INFERENCE_INTERVAL_MS = 110

type GestureRecognizerInstance = import('@mediapipe/tasks-vision').GestureRecognizer

let recognizerPromise: Promise<GestureRecognizerInstance> | null = null

async function getSharedGestureRecognizer(): Promise<GestureRecognizerInstance> {
  if (recognizerPromise) return recognizerPromise
  recognizerPromise = (async () => {
    const { FilesetResolver, GestureRecognizer } = await import('@mediapipe/tasks-vision')
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)
    const baseOptions = { modelAssetPath: GESTURE_MODEL_URL }
    try {
      return await GestureRecognizer.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 2,
      })
    } catch {
      return await GestureRecognizer.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
      })
    }
  })()

  recognizerPromise.catch(() => {
    recognizerPromise = null
  })
  return recognizerPromise
}

export interface UseGestureShutterParams {
  videoRef: RefObject<HTMLVideoElement | null>
  enabled: boolean
  active: boolean
  capturing: boolean
  paused: boolean
  onTrigger: () => void
}

export interface GestureShutterState {
  status: GestureShutterStatus
  progress: number
  holding: boolean
}

export function useGestureShutter({
  videoRef,
  enabled,
  active,
  capturing,
  paused,
  onTrigger,
}: UseGestureShutterParams): GestureShutterState {
  const [status, setStatus] = useState<GestureShutterStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [holding, setHolding] = useState(false)
  const trackerRef = useRef<VictoryHoldTracker | null>(null)
  const onTriggerRef = useRef(onTrigger)
  const lastVideoTimestampRef = useRef(0)
  const wasCapturingRef = useRef(false)

  onTriggerRef.current = onTrigger
  if (!trackerRef.current) {
    trackerRef.current = new VictoryHoldTracker()
  }

  useEffect(() => {
    if (capturing) {
      trackerRef.current?.reset()
      setProgress(0)
      setHolding(false)
    } else if (wasCapturingRef.current) {
      trackerRef.current?.startCooldown(performance.now())
    }
    wasCapturingRef.current = capturing
  }, [capturing])

  useEffect(() => {
    if (!enabled || !active) {
      trackerRef.current?.reset()
      setProgress(0)
      setHolding(false)
      if (!enabled) setStatus('idle')
      return
    }

    let cancelled = false
    let timerId = 0

    const runLoop = async () => {
      setStatus((current) => (current === 'ready' ? 'ready' : 'loading'))
      let recognizer: GestureRecognizerInstance
      try {
        recognizer = await getSharedGestureRecognizer()
      } catch {
        if (!cancelled) {
          setStatus('error')
          setProgress(0)
          setHolding(false)
        }
        return
      }
      if (cancelled) return
      setStatus('ready')

      const step = () => {
        if (cancelled) return
        const video = videoRef.current
        const canAnalyze = Boolean(
          !document.hidden
          && !capturing
          && !paused
          && video
          && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
          && video.videoWidth > 0
          && video.videoHeight > 0,
        )

        if (canAnalyze && video) {
          const nowMs = performance.now()
          const timestampMs = Math.max(lastVideoTimestampRef.current + 1, Math.round(nowMs))
          lastVideoTimestampRef.current = timestampMs
          try {
            const result = recognizer.recognizeForVideo(video, timestampMs)
            const detected = hasVictoryGesture(result.gestures, DEFAULT_MIN_VICTORY_SCORE)
            const snapshot = trackerRef.current!.update(detected, nowMs)
            setProgress(snapshot.progress)
            setHolding(snapshot.holding)
            if (snapshot.triggered) {
              onTriggerRef.current()
            }
          } catch {
            // Skip occasional dropped/corrupt video frame without breaking the loop.
          }
        } else {
          trackerRef.current?.reset()
          setProgress(0)
          setHolding(false)
        }

        timerId = window.setTimeout(step, INFERENCE_INTERVAL_MS)
      }

      timerId = window.setTimeout(step, INFERENCE_INTERVAL_MS)
    }

    void runLoop()

    return () => {
      cancelled = true
      if (timerId) window.clearTimeout(timerId)
      trackerRef.current?.reset()
      setProgress(0)
      setHolding(false)
    }
  }, [active, capturing, enabled, paused, videoRef])

  return { status, progress, holding }
}
