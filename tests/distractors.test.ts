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

  it("letter s uses the beep until a real distractor exists, then uses that letter", () => {
    const early = idsOf("s", letter("s").index);
    expect(early.callText).toBe("sas");
    expect(heardLetters(early.callText)).toContain("a");
    expect(early.choices.map((c) => c.id)).not.toContain("a");
    expect(early.choices.map((c) => c.id)).toContain("beep");
    expect(early.choices.map((c) => c.id)).toContain("s");
    const later = idsOf("s", letter("t").index);
    expect(later.callText).toBe("sas");
    expect(later.choices.map((c) => c.id)).not.toContain("a");
    expect(later.choices.map((c) => c.id)).toContain("t");
    expect(later.choices.map((c) => c.id)).toContain("s");
    const withUs = idsOf("s", letter("u").index);
    expect(withUs.callText).toBe("us");
    expect(withUs.assetId).toBe("at_syl_us");
    const heard = heardLetters(withUs.callText);
    expect(withUs.choices.map((c) => c.id)).toContain("s");
    for (const id of withUs.choices.map((c) => c.id)) {
      if (id === "beep" || id === "s") continue;
      expect(heard).not.toContain(id);
    }
    expect(withUs.choices.some((c) => c.id !== "s" && c.id !== "beep")).toBe(true);
  });

  it("still excludes every letter heard in the spoken prompt", () => {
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
    const heard = heardLetters(q.callText);
    expect(q.choices.map((c) => c.id)).not.toContain("a");
    expect(q.choices.map((c) => c.id)).toContain("s");
    for (const choice of q.choices) {
      if (choice.id === "s" || choice.id === "beep") continue;
      expect(heard).not.toContain(choice.id);
      expect(["t", "p", "i", "n"]).toContain(choice.id);
    }
  });

  it("t speaks a later prompt and does not offer a letter heard in it", () => {
    const q = idsOf("t", 3);
    expect(q.callText).toBe("tat");
    expect(q.assetId).toBe("at_syl_tat");
    expect(heardLetters(q.callText)).toContain("a");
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
