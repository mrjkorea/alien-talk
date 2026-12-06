/**
 * Jay 2026-12-07 (t120u): the five 2D games run on the curriculum.
 * Every round Amy says a closed syllable from at_syllables.json (game_call, calls, vc, cvc, and the
 * extra calls with available_from_index), built only from letters taught so far, and the child picks
 * the LETTER they heard. About 70% of rounds target the current letter, about 30% review earlier letters.
 * Wrong choices come from legalDistractorIds (taught letters only, heard letters excluded, c/k equivalent,
 * lookalikes kept apart until the newer letter's mini-test is passed) and choiceCount.
 */
import { syllableAssetId } from "../assets/book";
import { choiceCount } from "../curriculum/distractors";
import { legalDistractorIds, shuffle } from "../curriculum/questions";
import { BEEP_ID, type LetterEntry, type SyllablesFile } from "../curriculum/types";

export interface CurItem {
  call: string;
  asset: string;
  target: string;
  correct: string[];
  /** Letter ids (or "beep") shown on the shirts / squares, target included, shuffled. */
  choices: string[];
  review: boolean;
  /** Tag word rounds: the letter the call belongs to. */
  letter?: string;
}

export interface SimonItem {
  call: string;
  asset: string;
  /** The letter whose syllable this is. */
  from: string;
  go: boolean;
  review: boolean;
}

interface Syl {
  text: string;
  asset: string;
  avail: number;
}

const K_SOUND = ["c", "k"];

/** Letters a listener could think they heard, beyond the spelling: x is /ks/, qu is /kw/. */
function soundsIn(text: string): Set<string> {
  const out = new Set(text.split(""));
  if (text.includes("x")) ["s", "c", "k"].forEach((l) => out.add(l));
  if (text.startsWith("qu")) ["c", "k", "w"].forEach((l) => out.add(l));
  if (out.has("c") || out.has("k")) K_SOUND.forEach((l) => out.add(l));
  return out;
}

/** Does this syllable contain the letter's own sound? (qu's u is not /ʌ/; c and k share /k/.) */
function hasSound(text: string, letter: string): boolean {
  if (letter === "u" && text.startsWith("qu")) return text.slice(2).includes("u");
  if (letter === "c" || letter === "k") return text.includes("c") || text.includes("k");
  return text.includes(letter);
}

export class Curriculum2D {
  readonly focus: string;
  readonly index: number;
  readonly taught: string[];
  readonly review: string[];
  private entries = new Map<string, LetterEntry>();
  private all: Syl[] = [];
  private targetQueue: string[] = [];
  private reviewQueue: { text: string; letter: string }[] = [];
  private usedCalls = new Set<string>();
  rounds = 0;
  reviewRounds = 0;
  narrowed = false;

  constructor(
    private syl: SyllablesFile,
    focus: string,
    private miniPassed: Record<string, boolean>,
    reviewOrder: string[],
    private rng: () => number = Math.random,
  ) {
    this.focus = focus;
    const order = syl.order;
    this.index = Math.max(1, order.indexOf(focus) + 1);
    this.taught = order.slice(0, this.index);
    this.review = reviewOrder.filter((l) => this.taught.includes(l) && l !== focus);
    for (const e of syl.letters) this.entries.set(e.letter, e);
    const idx = (l: string) => order.indexOf(l) + 1;
    const seen = new Set<string>();
    const add = (text: string, asset?: string) => {
      const t = String(text || "").toLowerCase();
      if (!t || t === "as" || t === "sit" || seen.has(t)) return;
      const a = asset || (t.length === 1 ? `at_sound_${t}` : syllableAssetId(t) || "");
      if (!a) return;
      // A syllable is usable once every letter in it is taught.
      const avail = Math.max(...t.split("").map(idx));
      if (avail < 1) return;
      seen.add(t);
      this.all.push({ text: t, asset: a, avail });
    };
    for (const e of syl.letters) {
      if (e.type === "vowel" || e.game_call.length === 1) add(e.game_call, e.game_call_asset);
      else add(e.game_call, `at_syl_${e.game_call}`);
      for (const c of e.calls || []) add(c.syl);
      for (const s of (e.vc || []).concat(e.cvc || [])) add(s);
    }
  }

  private usable(): Syl[] {
    return this.all.filter((s) => s.avail <= this.index);
  }

  /** Syllables that let the child hear `letter`, from letters taught so far. */
  poolFor(letter: string): string[] {
    return this.usable()
      .filter((s) => hasSound(s.text, letter))
      .filter((s) => this.distractorsFor(s.text, letter).length > 0)
      .map((s) => s.text);
  }

  assetOf(text: string): string {
    return this.all.find((s) => s.text === text)?.asset || syllableAssetId(text) || "";
  }

  private distractorsFor(call: string, letter: string): string[] {
    const target = this.entries.get(letter);
    if (!target) return [];
    // Heard letters (and x = /ks/, qu = /kw/) are never wrong choices.
    const heardText = call + Array.from(soundsIn(call)).join("");
    const legal = legalDistractorIds({
      target,
      poolThroughIndex: this.index,
      narrowed: false,
      miniPassed: this.miniPassed,
      syllables: this.syl,
      callText: heardText,
    });
    const correct = new Set([letter, ...(target.also_correct_in_sound_mode || [])]);
    return legal.filter((id) => !correct.has(id));
  }

  private takeTarget(): string {
    if (!this.targetQueue.length) {
      const pool = this.poolFor(this.focus);
      this.targetQueue = shuffle(pool, this.rng);
      const fresh = this.targetQueue.filter((t) => !this.usedCalls.has(t));
      if (fresh.length) this.targetQueue = fresh.concat(this.targetQueue.filter((t) => this.usedCalls.has(t)));
    }
    return this.targetQueue.shift() || this.entries.get(this.focus)?.game_call || this.focus;
  }

  private takeReview(): { text: string; letter: string } | null {
    if (!this.review.length) return null;
    if (!this.reviewQueue.length) {
      const items: { text: string; letter: string }[] = [];
      for (const letter of this.review) {
        for (const text of this.poolFor(letter)) {
          // review items never contain the current letter, so they stay about the older sound
          if (hasSound(text, this.focus)) continue;
          items.push({ text, letter });
        }
      }
      // one entry per call (a call belongs to one review letter per pass)
      const byCall = new Map<string, { text: string; letter: string }>();
      for (const it of shuffle(items, this.rng)) if (!byCall.has(it.text)) byCall.set(it.text, it);
      this.reviewQueue = Array.from(byCall.values());
    }
    return this.reviewQueue.shift() || null;
  }

  private wantReview(): boolean {
    if (!this.review.length) return false;
    const share = this.rounds ? this.reviewRounds / this.rounds : 0;
    if (this.rounds >= 2 && share < 0.2) return true;
    if (share > 0.4) return false;
    return this.rng() < 0.3;
  }

  /** The next pick-the-letter round. */
  next(): CurItem {
    let call: string;
    let target: string;
    let review = false;
    const r = this.wantReview() ? this.takeReview() : null;
    if (r) {
      call = r.text;
      target = r.letter;
      review = true;
    } else {
      call = this.takeTarget();
      target = this.focus;
    }
    this.rounds += 1;
    if (review) this.reviewRounds += 1;
    this.usedCalls.add(call);
    const entry = this.entries.get(target)!;
    const legal = this.distractorsFor(call, target);
    const slots = Math.max(1, choiceCount(this.index, this.narrowed) - 1);
    this.narrowed = false;
    const letters = shuffle(legal.filter((id) => id !== BEEP_ID), this.rng);
    // after the newer letter's mini-test its lookalike partner is the first wrong choice
    const partner = (this.syl.distractor_rules.lookalikes || []).find((p) => p.pair.includes(target) && this.miniPassed[p.newer]);
    const other = partner ? partner.pair.find((l) => l !== target) : undefined;
    if (other && letters.includes(other)) letters.splice(letters.indexOf(other), 1), letters.unshift(other);
    const picked = letters.slice(0, slots);
    if (picked.length < slots && legal.includes(BEEP_ID)) picked.push(BEEP_ID);
    const correct = [target, ...(entry.also_correct_in_sound_mode || [])];
    return { call, asset: this.assetOf(call), target, correct, choices: shuffle([target, ...picked], this.rng), review };
  }

  /** Simon Says: GO if the syllable has the current letter's sound, STAY if not. About 60/40. */
  private simonGo: string[] = [];
  private simonStay: { text: string; letter: string }[] = [];
  nextSimon(): SimonItem {
    const stayPool = () => {
      const out: { text: string; letter: string }[] = [];
      for (const letter of this.review) {
        for (const text of this.poolFor(letter)) {
          if (soundsIn(text).has(this.focus) || hasSound(text, this.focus)) continue;
          if (!out.some((o) => o.text === text)) out.push({ text, letter });
        }
      }
      return shuffle(out, this.rng);
    };
    if (!this.simonStay.length) this.simonStay = stayPool();
    const canStay = this.simonStay.length > 0 || ["a", "s"].includes(this.focus);
    const stay = canStay && (this.rounds >= 1 ? this.rng() < 0.4 : false);
    this.rounds += 1;
    if (stay) {
      const it = this.simonStay.shift();
      this.reviewRounds += 1;
      if (it) return { call: it.text, asset: this.assetOf(it.text), from: it.letter, go: false, review: true };
      // a and s: the alien beep is the "not it" call
      return { call: BEEP_ID, asset: "at_line_alien_beep", from: BEEP_ID, go: false, review: false };
    }
    if (!this.simonGo.length) this.simonGo = shuffle(this.poolFor(this.focus), this.rng);
    const call = this.simonGo.shift() || this.entries.get(this.focus)!.game_call;
    return { call, asset: this.assetOf(call), from: this.focus, go: true, review: false };
  }

  /**
   * Tag (Jay t128u): the kids hold WORDS. The call is a curriculum syllable (same 70/30 mix as next());
   * the other kids hold different taught syllables that never sound the same (c/k spellings merged).
   */
  nextWords(): CurItem {
    const base = this.next();
    const sound = (t: string) => t.replace(/c/g, "k");
    const n = Math.max(2, Math.min(4, base.choices.length + (this.index >= 3 ? 1 : 0)));
    const same = this.usable().filter((x) => x.text !== base.call && sound(x.text) !== sound(base.call) && x.text.length > 1);
    const shape = (t: string) => (t.length === 2 ? "vc" : "cvc");
    const alike = shuffle(same.filter((x) => shape(x.text) === shape(base.call)), this.rng);
    const rest = shuffle(same.filter((x) => shape(x.text) !== shape(base.call)), this.rng);
    const words: string[] = [];
    for (const x of alike.concat(rest)) {
      if (words.length >= n - 1) break;
      if (!words.some((w) => sound(w) === sound(x.text))) words.push(x.text);
    }
    if (!words.length) words.push(BEEP_ID);
    return { call: base.call, asset: base.asset, target: base.call, correct: [base.call], choices: shuffle([base.call, ...words], this.rng), review: base.review, letter: base.target } as CurItem;
  }

  /** Every syllable this game could say right now (for the test hook). */
  inventory(): { target: string[]; review: Record<string, string[]> } {
    const review: Record<string, string[]> = {};
    for (const l of this.review) review[l] = this.poolFor(l);
    return { target: this.poolFor(this.focus), review };
  }
}
