import { beepOnlyDistractor, beepTargetsFromRules, choiceCount, heardLetters, lookalikeBlocked, lookalikesOf } from "./distractors";
import { BEEP_ASSET, BEEP_ID, type Choice, type LetterEntry, type Question, type SyllablesFile } from "./types";

export type { Choice, Question };

export const ALPHABET = "abcdefghijklmnopqrstuvwxyz".split("");

export interface SoundQuestionInput {
  target: LetterEntry;
  /** Curriculum index that sets the choice count and the taught pool (1-based). */
  poolThroughIndex: number;
  narrowed: boolean;
  /** Newer lookalike letter → its mini-test has been passed. */
  miniPassed: Record<string, boolean>;
  syllables: SyllablesFile;
  rng?: () => number;
}

function defaultRng(): number {
  return Math.random();
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function soundAsset(letter: string): string {
  return `at_sound_${letter}`;
}

function choiceFor(id: string): Choice {
  if (id === BEEP_ID) return { id: BEEP_ID, label: BEEP_ID, assetId: BEEP_ASSET };
  return { id, label: id, assetId: soundAsset(id) };
}

/** Distractor ids that are legal before the random draw. Exported for tests. */
export function legalDistractorIds(input: SoundQuestionInput): string[] {
  const targetId = input.target.letter;
  const rules = input.syllables.distractor_rules;
  const order = input.syllables.order;
  const poolIndex = Math.max(1, input.poolThroughIndex);
  const taught = order.slice(0, Math.min(poolIndex, order.length));
  const heard = new Set(heardLetters(input.target.game_call));
  const also = input.target.also_correct_in_sound_mode || [];
  const correctSet = new Set([targetId].concat(also));
  const lookalikes = lookalikesOf(rules);
  const beepOk = beepTargetsFromRules(rules).includes(targetId);
  const onlyBeep = beepOnlyDistractor(input.target.choice_note);
  const letterPool: string[] = [];
  if (!onlyBeep) {
    for (const id of taught) {
      if (correctSet.has(id)) continue;
      if (heard.has(id)) continue;
      if (lookalikeBlocked(targetId, id, lookalikes, input.miniPassed)) continue;
      letterPool.push(id);
    }
  }
  return beepOk ? [BEEP_ID].concat(letterPool) : letterPool;
}

/**
 * Sound-mode question. Call text and call asset come from the letter's game_call fields.
 * Distractors come only from letters taught through `poolThroughIndex`.
 */
export function buildSoundQuestion(input: SoundQuestionInput): Question {
  const rng = input.rng || defaultRng;
  const targetId = input.target.letter;
  const callText = input.target.game_call;
  const also = input.target.also_correct_in_sound_mode ? input.target.also_correct_in_sound_mode.slice() : [];
  const correct = [targetId].concat(also.filter((id) => id !== targetId));
  const poolIndex = Math.max(1, input.poolThroughIndex);
  const slots = Math.max(0, choiceCount(poolIndex, input.narrowed) - 1);
  const legal = legalDistractorIds(input);
  const beepFirst = legal.filter((id) => id === BEEP_ID);
  const letterPool = legal.filter((id) => id !== BEEP_ID);

  const picked: string[] = beepFirst.slice();
  const shuffledLetters = shuffle(letterPool, rng);
  for (const id of shuffledLetters) {
    if (picked.length >= slots) break;
    picked.push(id);
  }
  const distractors = picked.slice(0, slots);
  const choices = shuffle([choiceFor(targetId)].concat(distractors.map(choiceFor)), rng);

  return {
    mode: "sound",
    target: targetId,
    choices,
    assetId: input.target.game_call_asset,
    correct,
    callText,
  };
}

/**
 * Name mode: level N (the letter's alphabet position) offers exactly A..N.
 * c and k are different names, so only the target counts.
 */
export function buildNameQuestion(letter: string, rng?: () => number): Question {
  const id = letter.toLowerCase();
  const index = ALPHABET.indexOf(id);
  const n = index < 0 ? 1 : index + 1;
  const ids = ALPHABET.slice(0, n);
  const choices = shuffle(
    ids.map((ch) => ({ id: ch, label: ch.toUpperCase(), assetId: `at_name_${ch}` })),
    rng || defaultRng,
  );
  return {
    mode: "name",
    target: id,
    choices,
    assetId: `at_name_${id}`,
    correct: [id],
    callText: id,
  };
}

export function isCorrectChoice(question: Question, choiceId: string): boolean {
  return question.correct.indexOf(choiceId) !== -1;
}
