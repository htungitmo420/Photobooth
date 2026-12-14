export const VICTORY_GESTURE_NAME = 'Victory'
export const DEFAULT_MIN_VICTORY_SCORE = 0.62
export const DEFAULT_HOLD_DURATION_MS = 900
export const DEFAULT_DROP_TOLERANCE_MS = 240
export const DEFAULT_COOLDOWN_MS = 2500

export interface GestureCategoryLike {
  categoryName: string
  score: number
}

export interface VictoryHoldOptions {
  holdDurationMs?: number
  dropToleranceMs?: number
  cooldownMs?: number
}

export interface VictoryHoldSnapshot {
  progress: number
  holding: boolean
  triggered: boolean
  coolingDown: boolean
}

export function hasVictoryGesture(
  hands: ReadonlyArray<ReadonlyArray<GestureCategoryLike>> | undefined | null,
  minScore = DEFAULT_MIN_VICTORY_SCORE,
): boolean {
  if (!hands || hands.length === 0) return false
  for (const hand of hands) {
    for (const candidate of hand) {
      if (candidate.categoryName === VICTORY_GESTURE_NAME && candidate.score >= minScore) {
        return true
      }
    }
  }
  return false
}

export class VictoryHoldTracker {
  private readonly holdDurationMs: number
  private readonly dropToleranceMs: number
  private readonly cooldownMs: number
  private holdStartedAt: number | null = null
  private lastSeenAt: number | null = null
  private cooldownUntil = 0

  constructor(options: VictoryHoldOptions = {}) {
    this.holdDurationMs = Math.max(200, options.holdDurationMs ?? DEFAULT_HOLD_DURATION_MS)
    this.dropToleranceMs = Math.max(0, options.dropToleranceMs ?? DEFAULT_DROP_TOLERANCE_MS)
    this.cooldownMs = Math.max(0, options.cooldownMs ?? DEFAULT_COOLDOWN_MS)
  }

  reset(): void {
    this.holdStartedAt = null
    this.lastSeenAt = null
  }

  startCooldown(nowMs: number): void {
    this.reset()
    this.cooldownUntil = Math.max(this.cooldownUntil, nowMs + this.cooldownMs)
  }

  update(detected: boolean, nowMs: number): VictoryHoldSnapshot {
    if (nowMs < this.cooldownUntil) {
      this.reset()
      return { progress: 0, holding: false, triggered: false, coolingDown: true }
    }

    if (detected) {
      if (this.holdStartedAt === null) {
        this.holdStartedAt = nowMs
      }
      this.lastSeenAt = nowMs
      const heldMs = Math.max(0, nowMs - this.holdStartedAt)
      const progress = Math.min(1, heldMs / this.holdDurationMs)
      if (heldMs >= this.holdDurationMs) {
        this.startCooldown(nowMs)
        return { progress: 1, holding: false, triggered: true, coolingDown: true }
      }
      return { progress, holding: true, triggered: false, coolingDown: false }
    }

    // Tolerate brief 1-2 frame motion blur drops without resetting progress.
    if (
      this.holdStartedAt !== null
      && this.lastSeenAt !== null
      && nowMs - this.lastSeenAt <= this.dropToleranceMs
    ) {
      const heldMs = Math.max(0, this.lastSeenAt - this.holdStartedAt)
      return {
        progress: Math.min(0.99, heldMs / this.holdDurationMs),
        holding: true,
        triggered: false,
        coolingDown: false,
      }
    }

    this.reset()
    return { progress: 0, holding: false, triggered: false, coolingDown: false }
  }
}
