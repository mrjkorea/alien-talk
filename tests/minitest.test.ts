import { describe, expect, it } from "vitest";
import {
  isReviewLetter,
  miniItemIsReview,
  miniLength,
  miniPassNeed,
  miniTestPassed,
  practiceComplete,
  practiceQuota,
  reviewPool,
  reviewUntilIndex,
  wantsReview,
  MINI_ITEMS,
  MINI_PASS_NEED,
  MINI_REVIEW,
  PRACTICE_CORRECT,
} from "../src/curriculum/minitest";
import { freshProgress, letterState, mergeProgress, reviewLetters } from "../src/curriculum/progress";
import type { LetterEntry } from "../src/curriculum/types";

describe("mini-test pass rule", () => {
  it("passes at 3 of 4, and at 5 of 6 once two review items are added", () => {
    expect(MINI_ITEMS).toBe(4);
    expect(MINI_REVIEW).toBe(2);
    expect(MINI_PASS_NEED).toBe(3);
    expect(miniLength(false)).toBe(4);
    expect(miniLength(true)).toBe(6);
    expect(miniPassNeed(4)).toBe(3);
    expect(miniPassNeed(6)).toBe(5);
    expect(miniTestPassed(3)).toBe(true);
    expect(miniTestPassed(4)).toBe(true);
    expect(miniTestPassed(2)).toBe(false);
    expect(miniTestPassed(0)).toBe(false);
    expect(miniTestPassed(5, 6)).toBe(true);
    expect(miniTestPassed(4, 6)).toBe(false);
    expect(miniItemIsReview(1, true)).toBe(false);
    expect(miniItemIsReview(4, true)).toBe(false);
    expect(miniItemIsReview(5, true)).toBe(true);
    expect(miniItemIsReview(6, true)).toBe(true);
    expect(miniItemIsReview(4, false)).toBe(false);
  });

  it("a practice game is 8 corrects: 6 plus 2, then half review from group 3", () => {
    expect(PRACTICE_CORRECT).toBe(8);
    expect(practiceQuota(1, false)).toEqual({ focus: 8, review: 0 });
    expect(practiceQuota(1, true)).toEqual({ focus: 6, review: 2 });
    expect(practiceQuota(2, true)).toEqual({ focus: 6, review: 2 });
    expect(practiceQuota(3, true)).toEqual({ focus: 4, review: 4 });
    expect(wantsReview(1, 1, true, 0, 0)).toBe(false);
    expect(wantsReview(2, 1, true, 1, 0)).toBe(false);
    expect(wantsReview(3, 1, true, 2, 0)).toBe(true);
    expect(wantsReview(3, 1, true, 2, 2)).toBe(false);
    expect(wantsReview(2, 3, true, 1, 0)).toBe(true);
    expect(wantsReview(4, 3, true, 2, 4)).toBe(false);
    expect(practiceComplete(1, false, 8, 0)).toBe(true);
    expect(practiceComplete(1, false, 7, 0)).toBe(false);
    expect(practiceComplete(2, true, 6, 2)).toBe(true);
    expect(practiceComplete(2, true, 8, 0)).toBe(false);
    expect(practiceComplete(3, true, 4, 4)).toBe(true);
    expect(practiceComplete(3, true, 6, 2)).toBe(false);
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

  it("reviews earlier letters even after a pass", () => {
    const progress = freshProgress();
    letterState(progress, "a").mini = "pass";
    letterState(progress, "a").reviewUntil = 0;
    letterState(progress, "s").mini = "fail";
    letterState(progress, "s").reviewUntil = 5;
    const entries = [
      { letter: "a", index: 1 },
      { letter: "s", index: 2 },
      { letter: "t", index: 3 },
    ] as LetterEntry[];
    expect(reviewLetters(progress, entries, 3)).toEqual(["s", "a"]);
    expect(reviewLetters(progress, entries, 1)).toEqual([]);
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
