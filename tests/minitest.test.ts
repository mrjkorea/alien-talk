import { describe, expect, it } from "vitest";
import { isReviewLetter, miniTestPassed, reviewPool, reviewUntilIndex, MINI_ITEMS, MINI_PASS_NEED } from "../src/curriculum/minitest";
import { freshProgress, letterState, mergeProgress } from "../src/curriculum/progress";

describe("mini-test pass rule", () => {
  it("passes at 3 of 4 and fails under that", () => {
    expect(MINI_ITEMS).toBe(4);
    expect(MINI_PASS_NEED).toBe(3);
    expect(miniTestPassed(3)).toBe(true);
    expect(miniTestPassed(4)).toBe(true);
    expect(miniTestPassed(2)).toBe(false);
    expect(miniTestPassed(0)).toBe(false);
  });

  it("a miss sends the letter back for the next three letters", () => {
    expect(reviewUntilIndex(3, false)).toBe(6);
    expect(reviewUntilIndex(3, true)).toBe(0);
    expect(isReviewLetter(3, 6, 4)).toBe(true);
    expect(isReviewLetter(3, 6, 5)).toBe(true);
    expect(isReviewLetter(3, 6, 6)).toBe(true);
    expect(isReviewLetter(3, 6, 7)).toBe(false);
    expect(isReviewLetter(3, 6, 3)).toBe(false);
    const pool = reviewPool(
      [
        { letter: "t", index: 3, reviewUntil: 6 },
        { letter: "a", index: 1, reviewUntil: 0 },
      ],
      5,
    );
    expect(pool).toEqual(["t"]);
  });

  it("merges saves without downgrading a pass", () => {
    const local = freshProgress();
    letterState(local, "a").mini = "pass";
    letterState(local, "a").recent = [true, true];
    local.unlocked = 2;
    local.locale = "ko";
    local.localeAt = 10;
    const remote = freshProgress();
    letterState(remote, "a").mini = "fail";
    letterState(remote, "a").recent = [true, false, true, true, true, true, true, true, true, true];
    remote.unlocked = 4;
    remote.locale = "en";
    remote.localeAt = 5;
    const merged = mergeProgress(remote, local);
    expect(merged.letters.a.mini).toBe("pass");
    expect(merged.letters.a.recent).toHaveLength(10);
    expect(merged.unlocked).toBe(4);
    expect(merged.locale).toBe("ko");
  });
});
