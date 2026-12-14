import { describe, expect, it } from 'vitest'
import {
  VICTORY_GESTURE_NAME,
  VictoryHoldTracker,
  hasVictoryGesture,
} from '../src/gestureShutter'

describe('hasVictoryGesture', () => {
  it('matches Victory gesture above confidence threshold across any detected hand', () => {
    expect(
      hasVictoryGesture([
        [{ categoryName: 'Open_Palm', score: 0.94 }],
        [{ categoryName: VICTORY_GESTURE_NAME, score: 0.78 }],
      ]),
    ).toBe(true)
  })

  it('ignores non-Victory gestures, low confidence scores, and empty inputs', () => {
    expect(hasVictoryGesture([])).toBe(false)
    expect(hasVictoryGesture(null)).toBe(false)
    expect(hasVictoryGesture([[{ categoryName: 'Thumb_Up', score: 0.95 }]])).toBe(false)
    expect(hasVictoryGesture([[{ categoryName: VICTORY_GESTURE_NAME, score: 0.45 }]])).toBe(false)
  })
})

describe('VictoryHoldTracker', () => {
  it('requires continuous hold duration before triggering shutter and enters cooldown', () => {
    const tracker = new VictoryHoldTracker({
      holdDurationMs: 900,
      dropToleranceMs: 240,
      cooldownMs: 2500,
    })

    expect(tracker.update(true, 1000)).toEqual({
      progress: 0,
      holding: true,
      triggered: false,
      coolingDown: false,
    })

    const mid = tracker.update(true, 1450)
    expect(mid.holding).toBe(true)
    expect(mid.triggered).toBe(false)
    expect(mid.progress).toBeCloseTo(0.5, 2)

    const fired = tracker.update(true, 1900)
    expect(fired).toEqual({
      progress: 1,
      holding: false,
      triggered: true,
      coolingDown: true,
    })

    // Immediately holding again during 2.5s cooldown must NOT double-trigger
    expect(tracker.update(true, 3000)).toEqual({
      progress: 0,
      holding: false,
      triggered: false,
      coolingDown: true,
    })

    // After cooldown expires, tracker accepts new hold cleanly
    const afterCooldown = tracker.update(true, 4500)
    expect(afterCooldown.holding).toBe(true)
    expect(afterCooldown.coolingDown).toBe(false)
  })

  it('tolerates brief 1-2 frame drops but resets when hand is lowered longer than dropToleranceMs', () => {
    const tracker = new VictoryHoldTracker({
      holdDurationMs: 900,
      dropToleranceMs: 240,
      cooldownMs: 2500,
    })

    tracker.update(true, 1000)
    tracker.update(true, 1500)

    // Brief 150ms blur drop preserves progress
    const briefDrop = tracker.update(false, 1650)
    expect(briefDrop.holding).toBe(true)
    expect(briefDrop.progress).toBeGreaterThan(0.5)

    // Hand disappears for > 240ms -> cleanly resets to 0
    const dropped = tracker.update(false, 1800)
    expect(dropped).toEqual({
      progress: 0,
      holding: false,
      triggered: false,
      coolingDown: false,
    })
  })
})
