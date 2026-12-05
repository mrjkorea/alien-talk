import type { DistractorRules, LookalikeRule } from "./types";

/**
 * a stays at two (the letter and the beep). From s onward the count opens
 * to three so a real letter can sit beside the target as soon as one exists.
 * Index 10+ stays at four. A narrowed item is always two.
 */
export function choiceCount(letterIndex: number, narrowed: boolean): number {
  if (narrowed) return 2;
  if (letterIndex <= 1) return 2;
  if (letterIndex <= 9) return 3;
  return 4;
}

/** Letters actually spoken inside a call. `qu` still contributes both q and u. */
export function heardLetters(callText: string): string[] {
  const out: string[] = [];
  const s = String(callText || "").toLowerCase();
  for (let i = 0; i < s.length; i++) {
    const ch = s.charAt(i);
    if (ch >= "a" && ch <= "z") out.push(ch);
  }
  return out;
}

/**
 * "legal wrong choice only for targets a and s" → ["a", "s"].
 * Parsed from the rules text so a future edit of that sentence is picked up.
 */
export function beepTargetsFromRules(rules: DistractorRules | undefined): string[] {
  const text = String(rules?.beep || "");
  const match = text.match(/targets?\s+([a-z](?:\s+and\s+[a-z])*)/i);
  if (!match) return [];
  return match[1]
    .toLowerCase()
    .split(/\s+and\s+/)
    .map((part) => part.trim())
    .filter((part) => /^[a-z]$/.test(part));
}

export function lookalikesOf(rules: DistractorRules | undefined): LookalikeRule[] {
  return Array.isArray(rules?.lookalikes) ? rules!.lookalikes! : [];
}

function pairHit(target: string, candidate: string, rule: LookalikeRule): boolean {
  const pair = rule.pair;
  if (!pair || pair.length < 2) return false;
  return (pair[0] === target && pair[1] === candidate) || (pair[1] === target && pair[0] === candidate);
}

/**
 * Practice blocks a lookalike pair until the newer letter's mini-test is passed.
 * That letter's own mini-test is the exception: the caller allows the pair there.
 */
export function lookalikeBlocked(
  target: string,
  candidate: string,
  rules: LookalikeRule[],
  miniPassed: Record<string, boolean>,
): boolean {
  if (target === candidate) return false;
  for (const rule of rules) {
    if (!pairHit(target, candidate, rule)) continue;
    if (!miniPassed[rule.newer]) return true;
  }
  return false;
}

/** After the newer letter's mini-test, its partner is the distractor to draw first. */
export function lookalikePreferred(
  target: string,
  candidate: string,
  rules: LookalikeRule[],
  miniPassed: Record<string, boolean>,
): boolean {
  if (target === candidate) return false;
  for (const rule of rules) {
    if (!pairHit(target, candidate, rule)) continue;
    if (miniPassed[rule.newer]) return true;
  }
  return false;
}

/** choice_note that says the wrong choice is the beep and not a letter (letter a). */
export function beepOnlyDistractor(choiceNote: string | undefined): boolean {
  const note = String(choiceNote || "").toLowerCase();
  return note.includes("beep") && note.includes("not a letter");
}
