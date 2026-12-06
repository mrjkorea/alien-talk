import { freshNarrow, isMastered, type NarrowState } from "./mastery";
import { isReviewLetter } from "./minitest";
import type { LetterEntry } from "./types";

export const PROGRESS_VERSION = 1;

export interface LetterProgress {
  recent: boolean[];
  narrow: NarrowState;
  /** Game ids cleared at least once during this visit to the letter. */
  games: string[];
  slides: boolean;
  rap: boolean;
  mini: "pass" | "fail" | null;
  /** 0, or the curriculum index through which this letter stays in review. */
  reviewUntil: number;
}

export interface SavedProgress {
  v: number;
  locale: string;
  localeAt: number;
  openingSeen: boolean;
  endingSeen: boolean;
  groupBeats: number[];
  /** Highest unlocked letter index (1-based). */
  unlocked: number;
  bonusUnlocked: boolean;
  miniSkin: number;
  letters: Record<string, LetterProgress>;
}

export function emptyLetterProgress(): LetterProgress {
  return {
    recent: [],
    narrow: freshNarrow(),
    games: [],
    slides: false,
    rap: false,
    mini: null,
    reviewUntil: 0,
  };
}

export function freshProgress(): SavedProgress {
  return {
    v: PROGRESS_VERSION,
    locale: "en",
    localeAt: 0,
    openingSeen: false,
    endingSeen: false,
    groupBeats: [],
    unlocked: 1,
    bonusUnlocked: false,
    miniSkin: 0,
    letters: {},
  };
}

export function letterState(progress: SavedProgress, letter: string): LetterProgress {
  if (!progress.letters[letter]) progress.letters[letter] = emptyLetterProgress();
  const row = progress.letters[letter];
  if (!row.narrow) row.narrow = freshNarrow();
  if (!Array.isArray(row.recent)) row.recent = [];
  if (!Array.isArray(row.games)) row.games = [];
  return row;
}

export function miniPassedMap(progress: SavedProgress): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const key of Object.keys(progress.letters)) {
    out[key] = progress.letters[key].mini === "pass";
  }
  return out;
}

export function letterMastered(progress: SavedProgress, letter: string): boolean {
  return isMastered(letterState(progress, letter).recent);
}

export function allGamesCleared(progress: SavedProgress, letter: string, games: readonly string[]): boolean {
  const done = new Set(letterState(progress, letter).games);
  return games.every((id) => done.has(id));
}

export function normalizeProgress(raw: unknown): SavedProgress {
  const base = freshProgress();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Partial<SavedProgress>;
  base.locale = typeof obj.locale === "string" && obj.locale ? obj.locale : "en";
  base.localeAt = typeof obj.localeAt === "number" ? obj.localeAt : 0;
  base.openingSeen = !!obj.openingSeen;
  base.endingSeen = !!obj.endingSeen;
  base.groupBeats = Array.isArray(obj.groupBeats) ? obj.groupBeats.filter((n) => typeof n === "number") : [];
  base.unlocked = typeof obj.unlocked === "number" && obj.unlocked >= 1 ? Math.floor(obj.unlocked) : 1;
  base.bonusUnlocked = !!obj.bonusUnlocked;
  base.miniSkin = typeof obj.miniSkin === "number" ? obj.miniSkin : 0;
  if (obj.letters && typeof obj.letters === "object") {
    for (const key of Object.keys(obj.letters)) {
      const row = obj.letters[key];
      if (!row || typeof row !== "object") continue;
      const clean = emptyLetterProgress();
      clean.recent = Array.isArray(row.recent) ? row.recent.map(Boolean).slice(-10) : [];
      clean.narrow = {
        misses: Number(row.narrow?.misses) || 0,
        narrowed: !!row.narrow?.narrowed,
        hitsSinceNarrow: Number(row.narrow?.hitsSinceNarrow) || 0,
      };
      clean.games = Array.isArray(row.games) ? row.games.map(String) : [];
      clean.slides = !!row.slides;
      clean.rap = !!row.rap;
      clean.mini = row.mini === "pass" || row.mini === "fail" ? row.mini : null;
      clean.reviewUntil = Number(row.reviewUntil) || 0;
      base.letters[key] = clean;
    }
  }
  return base;
}

/**
 * Merge two saves without downgrading a pass or shrinking the unlock.
 * Locale follows the newer localeAt, matching Word Master's field.
 */
export function mergeProgress(a: SavedProgress, b: SavedProgress): SavedProgress {
  const out = freshProgress();
  const newerLocale = (b.localeAt || 0) >= (a.localeAt || 0);
  out.locale = newerLocale ? b.locale || a.locale : a.locale || b.locale;
  out.localeAt = Math.max(a.localeAt || 0, b.localeAt || 0);
  out.openingSeen = a.openingSeen || b.openingSeen;
  out.endingSeen = a.endingSeen || b.endingSeen;
  out.groupBeats = Array.from(new Set(a.groupBeats.concat(b.groupBeats))).sort((x, y) => x - y);
  out.unlocked = Math.max(a.unlocked, b.unlocked);
  out.bonusUnlocked = a.bonusUnlocked || b.bonusUnlocked;
  out.miniSkin = Math.max(a.miniSkin, b.miniSkin);
  const keys = new Set(Object.keys(a.letters).concat(Object.keys(b.letters)));
  for (const key of keys) {
    const left = a.letters[key];
    const right = b.letters[key];
    if (!left) {
      out.letters[key] = right;
      continue;
    }
    if (!right) {
      out.letters[key] = left;
      continue;
    }
    const recent = right.recent.length >= left.recent.length ? right.recent : left.recent;
    const mini = left.mini === "pass" || right.mini === "pass" ? "pass" : left.mini || right.mini;
    out.letters[key] = {
      recent,
      narrow: (right.narrow.misses + (right.narrow.narrowed ? 1 : 0)) >= (left.narrow.misses + (left.narrow.narrowed ? 1 : 0))
        ? right.narrow
        : left.narrow,
      games: Array.from(new Set(left.games.concat(right.games))),
      slides: left.slides || right.slides,
      rap: left.rap || right.rap,
      mini,
      reviewUntil: Math.max(left.reviewUntil, right.reviewUntil),
    };
  }
  return out;
}

/**
 * Every earlier letter stays in the review pool, including ones whose mini-test was passed.
 * A letter that is still inside its fail window is offered first.
 */
export function reviewLetters(progress: SavedProgress, entries: LetterEntry[], currentIndex: number): string[] {
  const earlier = entries.filter((entry) => entry.index > 0 && entry.index < currentIndex);
  const failed: string[] = [];
  const rest: string[] = [];
  for (const entry of earlier) {
    const row = progress.letters[entry.letter];
    const due = !!row && isReviewLetter(entry.index, row.reviewUntil, currentIndex);
    (due ? failed : rest).push(entry.letter);
  }
  return failed.concat(rest);
}
