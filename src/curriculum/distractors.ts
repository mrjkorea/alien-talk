import type { DistractorRules, LookalikeRule } from "./types";

/**
 * Suggested counts from distractor_rules (engine-tunable, implemented as specified):
 * index 1–3 → 2, 4–9 → 3, 10+ → 4. A narrowed item is always 2.
 */
export function choiceCount(letterIndex: number, narrowed: boolean): number {
  if (narrowed) return 2;
  if (letterIndex <= 3) return 2;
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

/**
 * While the newer letter of a pair has not passed its mini-test,
 * the two letters never appear together as target and wrong choice.
 */
export function lookalikeBlocked(
  target: string,
  candidate: string,
  rules: LookalikeRule[],
  miniPassed: Record<string, boolean>,
): boolean {
  if (target === candidate) return false;
  for (const rule of rules) {
    const pair = rule.pair;
    if (!pair || pair.length < 2) continue;
    const inPair = (pair[0] === target && pair[1] === candidate) || (pair[1] === target && pair[0] === candidate);
    if (!inPair) continue;
    if (!miniPassed[rule.newer]) return true;
  }
  return false;
}

/** choice_note that says the wrong choice is the beep and not a letter (letter a). */
export function beepOnlyDistractor(choiceNote: string | undefined): boolean {
  const note = String(choiceNote || "").toLowerCase();
  return note.includes("beep") && note.includes("not a letter");
}
