import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { beepTargetsFromRules, choiceCount, heardLetters } from "../src/curriculum/distractors";
import { buildSoundQuestion } from "../src/curriculum/questions";
import type { LetterEntry, SyllablesFile } from "../src/curriculum/types";

const syllables = JSON.parse(readFileSync(new URL("../data/at_syllables.json", import.meta.url), "utf8")) as SyllablesFile;

function letter(id: string): LetterEntry {
  const found = syllables.letters.find((row) => row.letter === id);
  if (!found) throw new Error("missing " + id);
  return found;
}

function idsOf(target: string, pool: number, seed = 1) {
  let n = seed;
  const rng = () => {
    n = (n * 16807) % 2147483647;
    return (n - 1) / 2147483646;
  };
  const question = buildSoundQuestion({
    target: letter(target),
    poolThroughIndex: pool,
    narrowed: false,
    miniPassed: {},
    syllables,
    rng,
  });
  return question;
}

describe("heard letters and the growing pool", () => {
  it("reads beep targets from the rules text", () => {
    expect(beepTargetsFromRules(syllables.distractor_rules).sort()).toEqual(["a", "s"]);
  });

  it("letter a is short a versus the alien beep", () => {
    const q = idsOf("a", 1);
    expect(q.callText).toBe(letter("a").game_call);
    expect(q.assetId).toBe(letter("a").game_call_asset);
    expect(q.choices.map((c) => c.id).sort()).toEqual(["a", "beep"]);
    expect(q.correct).toEqual(["a"]);
    const beep = q.choices.find((c) => c.id === "beep");
    expect(beep?.assetId).toBe("at_line_alien_beep");
  });

  it("letter s never offers a letter that is heard in the call, and uses the beep", () => {
    const call = letter("s").game_call;
    expect(heardLetters(call)).toContain("a");
    const q = idsOf("s", letter("s").index);
    expect(q.callText).toBe(call);
    expect(q.choices.map((c) => c.id)).not.toContain("a");
    expect(q.choices.map((c) => c.id)).toContain("beep");
    expect(q.choices.map((c) => c.id)).toContain("s");
  });

  it("still excludes a heard letter if the s call changes to sas", () => {
    const changed: LetterEntry = { ...letter("s"), game_call: "sas", game_call_asset: "at_sound_s" };
    let n = 3;
    const q = buildSoundQuestion({
      target: changed,
      poolThroughIndex: 6,
      narrowed: false,
      miniPassed: {},
      syllables,
      rng: () => {
        n = (n * 48271) % 2147483647;
        return (n - 1) / 2147483646;
      },
    });
    expect(q.callText).toBe("sas");
    expect(q.choices.map((c) => c.id)).not.toContain("a");
    expect(q.choices.map((c) => c.id)).toContain("beep");
    for (const choice of q.choices) {
      if (choice.id === "s" || choice.id === "beep") continue;
      expect(heardLetters("sas")).not.toContain(choice.id);
      expect(["t", "p", "i", "n"]).toContain(choice.id);
    }
  });

  it("t does not offer a, because a is inside the call", () => {
    const q = idsOf("t", 3);
    expect(heardLetters(letter("t").game_call)).toContain("a");
    expect(q.choices.map((c) => c.id)).not.toContain("a");
    expect(q.choices.map((c) => c.id)).not.toContain("beep");
    expect(q.choices.map((c) => c.id).sort()).toEqual(["s", "t"]);
  });

  it("distractors stay inside the taught pool", () => {
    const q = idsOf("p", 4);
    for (const choice of q.choices) {
      if (choice.id === "beep") continue;
      expect(["a", "s", "t", "p"]).toContain(choice.id);
    }
    expect(q.choices.map((c) => c.id)).not.toContain("i");
    expect(q.choices.length).toBeLessThanOrEqual(choiceCount(4, false));
  });

  it("two misses narrow the next question to two choices", () => {
    let n = 9;
    const q = buildSoundQuestion({
      target: letter("n"),
      poolThroughIndex: 6,
      narrowed: true,
      miniPassed: {},
      syllables,
      rng: () => {
        n = (n * 16807) % 2147483647;
        return (n - 1) / 2147483646;
      },
    });
    expect(q.choices).toHaveLength(2);
    expect(q.choices.map((c) => c.id)).toContain("n");
  });
});
