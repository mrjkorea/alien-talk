import { describe, expect, it } from "vitest";
import { applyNarrow, correctInWindow, freshNarrow, isMastered, recordAttempt } from "../src/curriculum/mastery";

describe("mastery window", () => {
  it("needs 8 correct inside a full last-10 window", () => {
    let recent: boolean[] = [];
    for (let i = 0; i < 8; i++) recent = recordAttempt(recent, true);
    expect(isMastered(recent)).toBe(false);
    recent = recordAttempt(recent, false);
    recent = recordAttempt(recent, false);
    expect(recent).toHaveLength(10);
    expect(correctInWindow(recent)).toBe(8);
    expect(isMastered(recent)).toBe(true);
  });

  it("7 of the last 10 is not enough", () => {
    let recent: boolean[] = [];
    for (let i = 0; i < 7; i++) recent = recordAttempt(recent, true);
    for (let i = 0; i < 3; i++) recent = recordAttempt(recent, false);
    expect(isMastered(recent)).toBe(false);
  });

  it("rolls off older attempts", () => {
    let recent: boolean[] = [];
    for (let i = 0; i < 3; i++) recent = recordAttempt(recent, false);
    for (let i = 0; i < 10; i++) recent = recordAttempt(recent, true);
    expect(recent).toHaveLength(10);
    expect(isMastered(recent)).toBe(true);
  });
});

describe("two misses narrow the item", () => {
  it("drops to two after two misses in a row and widens after two successes", () => {
    let state = freshNarrow();
    let event: string = "none";
    ({ state, event } = applyNarrow(state, false));
    expect(event).toBe("none");
    expect(state.narrowed).toBe(false);
    ({ state, event } = applyNarrow(state, false));
    expect(event).toBe("narrowed");
    expect(state.narrowed).toBe(true);
    ({ state, event } = applyNarrow(state, true));
    expect(event).toBe("none");
    expect(state.narrowed).toBe(true);
    ({ state, event } = applyNarrow(state, true));
    expect(event).toBe("widened");
    expect(state.narrowed).toBe(false);
  });

  it("a hit between misses resets the streak", () => {
    let state = freshNarrow();
    ({ state } = applyNarrow(state, false));
    ({ state } = applyNarrow(state, true));
    ({ state } = applyNarrow(state, false));
    expect(state.narrowed).toBe(false);
    expect(state.misses).toBe(1);
  });
});
