import { syllableAssetId } from "../assets/book";
import {
  beepOnlyDistractor,
  beepTargetsFromRules,
  choiceCount,
  heardLetters,
  lookalikeBlocked,
  lookalikePreferred,
  lookalikesOf,
} from "./distractors";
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
  /**
   * This letter's own mini-test may offer its lookalike (b/d, m/n, e/i, p/q).
   * Practice still blocks the pair until the mini-test is passed.
   */
  allowLookalikes?: boolean;
  /** Spoken prompt. Defaults to game_call when a caller has not picked one yet. */
  callText?: string;
}

export interface Prompt {
  text: string;
  assetId: string;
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

/**
 * One printed form of a call. A single letter is "A" or "a".
 * A longer call is "Sat" or "sat". Beep stays the picture word.
 * The same round never shows both cases: each choice is spelled once.
 */
export function spellChoice(text: string, rng: () => number): string {
  const raw = (text || "").toLowerCase();
  if (!raw || raw === "beep") return raw || "beep";
  if (rng() >= 0.5) return raw;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function printedSource(syllables: SyllablesFile, id: string, poolThroughIndex: number): string {
  if (id === BEEP_ID) return BEEP_ID;
  if (poolThroughIndex > 1) return id;
  return syllables.letters.find((row) => row.letter === id)?.game_call || id;
}

function labelFor(
  syllables: SyllablesFile,
  id: string,
  poolThroughIndex: number,
  rng: () => number,
  used: Set<string>,
): string {
  if (id === BEEP_ID) return BEEP_ID;
  const source = printedSource(syllables, id, poolThroughIndex);
  let label = spellChoice(source, rng);
  if (used.has(label.toLowerCase())) label = source;
  used.add(label.toLowerCase());
  return label;
}

/** game_call, then later calls, then the letter's vc and cvc. The banned a-s syllable is dropped. */
export function promptOptions(entry: LetterEntry, throughIndex: number): Prompt[] {
  const seen = new Set<string>();
  const out: Prompt[] = [];
  const add = (syl: string, assetId?: string) => {
    const text = String(syl || "").toLowerCase();
    if (!text || text === "as" || seen.has(text)) return;
    const asset = assetId || (text.length === 1 ? `at_sound_${text}` : syllableAssetId(text) || "");
    if (!asset) return;
    seen.add(text);
    out.push({ text, assetId: asset });
  };
  add(entry.game_call, entry.game_call_asset);
  for (const call of entry.calls || []) {
    if (call.available_from_index <= throughIndex) add(call.syl);
  }
  for (const syl of (entry.vc || []).concat(entry.cvc || [])) add(syl);
  return out;
}

function leavesDistractor(text: string, entry: LetterEntry, throughIndex: number, order: string[]): boolean {
  const taught = order.slice(0, Math.min(throughIndex, order.length)).filter((id) => id !== entry.letter);
  if (!taught.length) return true;
  const heard = new Set(heardLetters(text));
  return taught.some((id) => !heard.has(id));
}

/**
 * A later prompt (it/ot/et, us, sat…) once one is available.
 * If every later prompt hears every other taught letter, keep one that still leaves a real distractor.
 */
export function pickPrompt(entry: LetterEntry, throughIndex: number, order: string[], rng: () => number): Prompt {
  const options = promptOptions(entry, throughIndex);
  const fallback = { text: entry.game_call || entry.letter, assetId: entry.game_call_asset || `at_sound_${entry.letter}` };
  if (!options.length) return fallback;
  if (options.length === 1) return options[0];
  const later = options.slice(1);
  const goodLater = later.filter((prompt) => leavesDistractor(prompt.text, entry, throughIndex, order));
  if (goodLater.length) return goodLater[Math.floor(rng() * goodLater.length)];
  const good = options.filter((prompt) => leavesDistractor(prompt.text, entry, throughIndex, order));
  if (good.length) return good[Math.floor(rng() * good.length)];
  return later[Math.floor(rng() * later.length)];
}

/** Distractor ids that are legal before the random draw. Exported for tests. */
export function legalDistractorIds(input: SoundQuestionInput): string[] {
  const targetId = input.target.letter;
  const rules = input.syllables.distractor_rules;
  const order = input.syllables.order;
  const poolIndex = Math.max(1, input.poolThroughIndex);
  const taught = order.slice(0, Math.min(poolIndex, order.length));
  const heard = new Set(heardLetters(input.callText || input.target.game_call));
  const also = input.target.also_correct_in_sound_mode || [];
  const correctSet = new Set([targetId].concat(also));
  const lookalikes = lookalikesOf(rules);
  const beepOk = beepTargetsFromRules(rules).includes(targetId);
  const onlyBeep = beepOnlyDistractor(input.target.choice_note) && poolIndex <= 1;
  const letterPool: string[] = [];
  if (!onlyBeep) {
    for (const id of taught) {
      if (correctSet.has(id)) continue;
      if (heard.has(id)) continue;
      if (!input.allowLookalikes && lookalikeBlocked(targetId, id, lookalikes, input.miniPassed)) continue;
      letterPool.push(id);
    }
  }
  return beepOk ? [BEEP_ID].concat(letterPool) : letterPool;
}

/**
 * Sound-mode question. The spoken prompt is a later syllable once one is available.
 * Distractors come only from letters taught through `poolThroughIndex`.
 * Once more than one letter is taught, the badge is the letter, not the spelling of the prompt.
 */
export function buildSoundQuestion(input: SoundQuestionInput): Question {
  const rng = input.rng || defaultRng;
  const targetId = input.target.letter;
  const prompt = input.callText
    ? {
        text: input.callText,
        assetId: input.callText === input.target.game_call
          ? input.target.game_call_asset
          : (input.callText.length === 1 ? `at_sound_${input.callText}` : syllableAssetId(input.callText) || input.target.game_call_asset),
      }
    : pickPrompt(input.target, Math.max(1, input.poolThroughIndex), input.syllables.order || [], rng);
  const asked: SoundQuestionInput = { ...input, callText: prompt.text };
  const also = input.target.also_correct_in_sound_mode ? input.target.also_correct_in_sound_mode.slice() : [];
  const correct = [targetId].concat(also.filter((id) => id !== targetId));
  const poolIndex = Math.max(1, input.poolThroughIndex);
  const slots = Math.max(0, choiceCount(poolIndex, input.narrowed) - 1);
  const legal = legalDistractorIds(asked);
  const lookalikes = lookalikesOf(input.syllables.distractor_rules);
  const letterPool = legal.filter((id) => id !== BEEP_ID);
  const lookalikeIds = letterPool.filter((id) =>
    lookalikes.some((rule) => {
      const pair = rule.pair || [];
      return (pair[0] === targetId && pair[1] === id) || (pair[1] === targetId && pair[0] === id);
    }),
  );
  const front = lookalikeIds.filter((id) => input.allowLookalikes || lookalikePreferred(targetId, id, lookalikes, input.miniPassed));
  const rest = shuffle(letterPool.filter((id) => !front.includes(id)), rng);
  const picked: string[] = [];
  for (const id of front.concat(rest)) {
    if (picked.length >= slots) break;
    picked.push(id);
  }
  if (picked.length < slots && legal.includes(BEEP_ID)) picked.push(BEEP_ID);
  const distractors = picked.slice(0, slots);
  const used = new Set<string>();
  const stamped = [targetId].concat(distractors).map((id) => {
    const choice = id === BEEP_ID
      ? { id: BEEP_ID, label: BEEP_ID, assetId: BEEP_ASSET }
      : { id, label: labelFor(input.syllables, id, poolIndex, rng, used), assetId: soundAsset(id) };
    if (id === BEEP_ID) used.add(BEEP_ID);
    return choice;
  });
  const choices = shuffle(stamped, rng);

  return {
    mode: "sound",
    target: targetId,
    choices,
    assetId: prompt.assetId,
    correct,
    callText: prompt.text,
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
  const roll = rng || defaultRng;
  const used = new Set<string>();
  const choices = shuffle(
    ids.map((ch) => {
      let label = spellChoice(ch, roll);
      if (used.has(label.toLowerCase())) label = ch;
      used.add(label.toLowerCase());
      return { id: ch, label, assetId: `at_name_${ch}` };
    }),
    roll,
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

/** The mixed-case spelling drawn on the thing the player touches. */
export function choiceLabel(question: Question, choiceId: string): string {
  return question.choices.find((item) => item.id === choiceId)?.label || choiceId;
}
