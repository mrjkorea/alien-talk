import type { AssetBook } from "../assets/book";
import type { AudioBus } from "../audio/bus";
import { applyNarrow, isMastered, recordAttempt } from "../curriculum/mastery";
import { miniItemIsReview, miniTestPassed, reviewUntilIndex, wantsReview } from "../curriculum/minitest";
import {
  allGamesCleared,
  freshProgress,
  letterState,
  miniPassedMap,
  reviewLetters,
  type SavedProgress,
} from "../curriculum/progress";
import { buildNameQuestion, buildSoundQuestion, type Question } from "../curriculum/questions";
import type { LetterEntry, ManifestFile, SyllablesFile } from "../curriculum/types";
import type { StudySession } from "../studyworld/adapter";
import { persistProgress, postMilestone } from "../studyworld/adapter";

export const GAME_IDS = ["dodgeball", "tag", "simon", "hide", "hopscotch"] as const;
export type GameId = (typeof GAME_IDS)[number];
export type Pass = "sound" | "name";
export type Kind = "practice" | "mini";

export interface RouteMap {
  scene: "map";
}
export interface RouteSlides {
  scene: "slides";
}
export interface RouteRap {
  scene: "rap";
}
export interface RouteSong {
  scene: "song";
  which: string;
  next: "map" | "bonus";
}
export interface RoutePick {
  scene: "pick";
}
export interface RouteShout {
  scene: "shout";
}
export interface RoutePlay {
  scene: "play";
}
export interface RouteCelebrate {
  scene: "celebrate";
  passed: boolean;
  correct: number;
}
export interface RouteStory {
  scene: "story";
  which: string;
  next: "map" | "bonus";
}
export interface RouteBonus {
  scene: "bonus";
}
export interface RouteTap {
  scene: "tap";
}

export type Route =
  | RouteMap
  | RouteSlides
  | RouteRap
  | RouteSong
  | RoutePick
  | RouteShout
  | RoutePlay
  | RouteCelebrate
  | RouteStory
  | RouteBonus
  | RouteTap;

export const world = {
  manifest: null as ManifestFile | null,
  syllables: null as SyllablesFile | null,
  songs: [] as string[],
  progress: freshProgress(),
  book: null as AssetBook | null,
  audio: null as AudioBus | null,
  session: { mode: "device", studentId: "", teacher: false } as StudySession,
  focus: "a",
  pass: "sound" as Pass,
  game: "dodgeball" as GameId,
  kind: "practice" as Kind,
  round: 0,
  /** Correct answers this game, split into the new letter and review. */
  tally: { focus: 0, review: 0 },
  route: { scene: "tap" } as Route,
  debug: false,
  /** Teacher opened bonus for this page load without waiting for the sound pass. */
  bonusPermit: false,
};

/** Load the manifest part for this letter's group. Shared lines are already loaded. */
export function ensureLetter(letter: string): Promise<void> {
  const group = world.syllables?.letters.find((row) => row.letter === letter)?.group || 1;
  return world.book?.ensurePart(`g${group}`) ?? Promise.resolve();
}

/** Names, songs, and the ending live in the final part. */
export function ensureFinale(): Promise<void> {
  return world.book?.ensurePart("final") ?? Promise.resolve();
}

export function entryOf(letter: string): LetterEntry {
  const found = world.syllables?.letters.find((row) => row.letter === letter);
  if (!found) throw new Error("Unknown letter " + letter);
  return found;
}

export function order(): string[] {
  return world.syllables?.order || [];
}

export function canOpen(index: number): boolean {
  return world.session.teacher || index <= world.progress.unlocked;
}

export function save(): void {
  persistProgress(world.session, world.progress);
}

export function applyLocaleFromProgress(): void {
  /* filled by main to avoid an i18n import cycle in tests */
}

let localeApply: (code: string) => void = () => undefined;
export function setLocaleApply(fn: (code: string) => void): void {
  localeApply = fn;
}

export function setLocaleOnProgress(code: string): void {
  world.progress.locale = code;
  world.progress.localeAt = Date.now();
  localeApply(code);
  save();
}

export function resetTally(): void {
  world.round = 0;
  world.tally = { focus: 0, review: 0 };
}

export function makeQuestion(forceLetter?: string): Question {
  if (world.pass === "name") return buildNameQuestion(forceLetter || world.focus);
  const session = entryOf(world.focus);
  let targetId = forceLetter || world.focus;
  let review = false;
  const earlier = session.index > 1;
  const reviews = earlier ? reviewLetters(world.progress, world.syllables?.letters || [], session.index) : [];
  if (!forceLetter) {
    world.round += 1;
    const reviewNow = world.kind === "mini"
      ? miniItemIsReview(world.round, earlier)
      : wantsReview(world.round, session.group, earlier, world.tally.focus, world.tally.review);
    if (reviewNow && reviews.length) {
      targetId = reviews[(world.round - 1) % reviews.length];
      review = true;
    }
  }
  const target = entryOf(targetId);
  const row = letterState(world.progress, targetId);
  const question = buildSoundQuestion({
    target,
    poolThroughIndex: session.index,
    narrowed: row.narrow.narrowed,
    miniPassed: miniPassedMap(world.progress),
    syllables: world.syllables!,
    allowLookalikes: world.kind === "mini" && targetId === session.letter,
  });
  question.review = review;
  return question;
}

export interface AttemptOutcome {
  event: "none" | "narrowed" | "widened";
  mastered: boolean;
}

export function recordAnswer(letter: string, correct: boolean, review = false): AttemptOutcome {
  const row = letterState(world.progress, letter);
  row.recent = recordAttempt(row.recent, correct);
  const applied = applyNarrow(row.narrow, correct);
  row.narrow = applied.state;
  if (correct) {
    if (review) world.tally.review += 1;
    else world.tally.focus += 1;
  }
  save();
  return { event: applied.event, mastered: isMastered(row.recent) };
}

export function readyForMini(letter: string): boolean {
  if (world.session.teacher) return true;
  const row = letterState(world.progress, letter);
  return row.slides && row.rap && allGamesCleared(world.progress, letter, GAME_IDS) && isMastered(row.recent);
}

export function finishMini(letter: string, correct: number, total = 4): boolean {
  const entry = entryOf(letter);
  const passed = miniTestPassed(correct, total);
  const row = letterState(world.progress, letter);
  if (row.mini !== "pass") row.mini = passed ? "pass" : "fail";
  row.reviewUntil = reviewUntilIndex(entry.index, passed || row.mini === "pass");
  if (row.mini === "pass") row.reviewUntil = 0;
  if (passed) {
    world.progress.unlocked = Math.max(world.progress.unlocked, entry.index + 1);
    if (entry.index >= order().length) world.progress.bonusUnlocked = true;
  }
  world.progress.miniSkin += 1;
  save();
  postMilestone({
    itemId: `letter:${letter}`,
    scoreValue: correct,
    scoreMax: total,
    correctness: passed ? "correct" : "incorrect",
    unitId: `group-${entry.group}`,
    lessonId: letter,
    metadata: { mode: world.pass, game: world.game },
  });
  return passed;
}

export function markGameCleared(letter: string, game: GameId): void {
  const row = letterState(world.progress, letter);
  if (!row.games.includes(game)) row.games.push(game);
  save();
}

export function bonusOpen(): boolean {
  return world.progress.bonusUnlocked || world.session.teacher || world.bonusPermit;
}

export function replaceProgress(progress: SavedProgress): void {
  world.progress = progress;
  localeApply(progress.locale || "en");
}
