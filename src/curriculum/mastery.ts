import type { NarrowState } from "./types";

export type { NarrowState };

/** Next letter unlocks at 8 correct inside the last 10 attempts. */
export const MASTERY_WINDOW = 10;
export const MASTERY_NEED = 8;

/** Two correct answers in a row reopen the wider choice set. */
export const WIDEN_AFTER = 2;

export function recordAttempt(recent: boolean[], correct: boolean): boolean[] {
  const next = recent.concat(correct);
  if (next.length <= MASTERY_WINDOW) return next;
  return next.slice(next.length - MASTERY_WINDOW);
}

export function correctInWindow(recent: boolean[]): number {
  const window = recent.slice(-MASTERY_WINDOW);
  let n = 0;
  for (const hit of window) if (hit) n += 1;
  return n;
}

/** Mastered only once a full window of 10 exists and at least 8 are correct. */
export function isMastered(recent: boolean[]): boolean {
  if (recent.length < MASTERY_WINDOW) return false;
  return correctInWindow(recent) >= MASTERY_NEED;
}

export function freshNarrow(): NarrowState {
  return { misses: 0, narrowed: false, hitsSinceNarrow: 0 };
}

export type NarrowEvent = "none" | "narrowed" | "widened";

/**
 * Two misses in a row on the same item drop the choice count to two.
 * Successes clear the miss streak. Two successes while narrowed widen it again.
 */
export function applyNarrow(state: NarrowState, correct: boolean): { state: NarrowState; event: NarrowEvent } {
  if (!correct) {
    const misses = state.misses + 1;
    if (misses >= 2 && !state.narrowed) {
      return { state: { misses, narrowed: true, hitsSinceNarrow: 0 }, event: "narrowed" };
    }
    return { state: { misses, narrowed: state.narrowed, hitsSinceNarrow: 0 }, event: "none" };
  }
  if (state.narrowed) {
    const hits = state.hitsSinceNarrow + 1;
    if (hits >= WIDEN_AFTER) {
      return { state: { misses: 0, narrowed: false, hitsSinceNarrow: 0 }, event: "widened" };
    }
    return { state: { misses: 0, narrowed: true, hitsSinceNarrow: hits }, event: "none" };
  }
  return { state: { misses: 0, narrowed: false, hitsSinceNarrow: 0 }, event: "none" };
}
