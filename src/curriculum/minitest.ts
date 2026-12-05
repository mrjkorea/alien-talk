/** Mini-test is 4 items. Pass is 3 of 4. A miss does not end it early. */
export const MINI_ITEMS = 4;
export const MINI_PASS_NEED = 3;

/** A failed letter stays in review across the next three letters. */
export const REVIEW_SPAN = 3;

export function miniTestPassed(correctCount: number, total: number = MINI_ITEMS): boolean {
  if (total !== MINI_ITEMS) return correctCount >= MINI_PASS_NEED && total >= MINI_PASS_NEED && correctCount / total >= MINI_PASS_NEED / MINI_ITEMS;
  return correctCount >= MINI_PASS_NEED;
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
