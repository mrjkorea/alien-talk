/** Focus items in a mini-test. Two review items are added once an earlier letter exists. */
export const MINI_ITEMS = 4;
export const MINI_REVIEW = 2;
/** 3 of 4, and the same ratio once the two review items are added (5 of 6). */
export const MINI_PASS_NEED = 3;

/** A practice game ends on this many correct answers. */
export const PRACTICE_CORRECT = 8;
/** With earlier letters: six on the new letter, two review. Group 3 onward is half and half. */
export const PRACTICE_FOCUS = 6;
export const PRACTICE_REVIEW = 2;

/** A failed letter stays in review across the next three letters. */
export const REVIEW_SPAN = 3;

export function miniLength(hasEarlier: boolean): number {
  return hasEarlier ? MINI_ITEMS + MINI_REVIEW : MINI_ITEMS;
}

/** Items are 1-based. The two added review items are the last two of a six-item test. */
export function miniItemIsReview(item: number, hasEarlier: boolean): boolean {
  if (!hasEarlier) return false;
  return item > miniLength(true) - MINI_REVIEW;
}

export function miniPassNeed(total: number): number {
  return Math.ceil((total * MINI_PASS_NEED) / MINI_ITEMS);
}

export function miniTestPassed(correctCount: number, total: number = MINI_ITEMS): boolean {
  return correctCount >= miniPassNeed(total);
}

export function practiceQuota(group: number, hasEarlier: boolean): { focus: number; review: number } {
  if (!hasEarlier) return { focus: PRACTICE_CORRECT, review: 0 };
  if (group >= 3) return { focus: PRACTICE_CORRECT / 2, review: PRACTICE_CORRECT / 2 };
  return { focus: PRACTICE_FOCUS, review: PRACTICE_REVIEW };
}

/**
 * Review mix while a practice game is still short of its quota.
 * About one item in three, then one in two from group 3. The first item is the new letter.
 */
export function wantsReview(
  round: number,
  group: number,
  hasEarlier: boolean,
  focusGot: number,
  reviewGot: number,
): boolean {
  if (!hasEarlier || round <= 1) return false;
  const quota = practiceQuota(group, true);
  if (reviewGot >= quota.review) return false;
  if (focusGot >= quota.focus) return true;
  const every = group >= 3 ? 2 : 3;
  return round % every === 0;
}

export function practiceComplete(group: number, hasEarlier: boolean, focusGot: number, reviewGot: number): boolean {
  const quota = practiceQuota(group, hasEarlier);
  return focusGot >= quota.focus && reviewGot >= quota.review;
}

/**
 * Fail → review through the next three letter indexes.
 * Pass → the letter leaves the review pool.
 */
export function reviewUntilIndex(letterIndex: number, passed: boolean): number {
  if (passed) return 0;
  return letterIndex + REVIEW_SPAN;
}

/** True while `currentIndex` is one of the next three letters after a miss. */
export function isReviewLetter(letterIndex: number, reviewUntil: number, currentIndex: number): boolean {
  if (reviewUntil <= 0) return false;
  return currentIndex > letterIndex && currentIndex <= reviewUntil;
}

export function reviewPool(
  letters: { letter: string; index: number; reviewUntil: number }[],
  currentIndex: number,
): string[] {
  return letters.filter((row) => isReviewLetter(row.index, row.reviewUntil, currentIndex)).map((row) => row.letter);
}
