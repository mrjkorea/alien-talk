import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { lookalikeBlocked } from "../src/curriculum/distractors";
import { buildSoundQuestion, legalDistractorIds } from "../src/curriculum/questions";
import type { SyllablesFile } from "../src/curriculum/types";

const syllables = JSON.parse(readFileSync(new URL("../data/at_syllables.json", import.meta.url), "utf8")) as SyllablesFile;

function question(target: string, passed: Record<string, boolean>) {
  const row = syllables.letters.find((item) => item.letter === target)!;
  let n = 11;
  return buildSoundQuestion({
    target: row,
    poolThroughIndex: row.index,
    narrowed: false,
    miniPassed: passed,
    syllables,
    rng: () => {
      n = (n * 16807) % 2147483647;
      return (n - 1) / 2147483646;
    },
  });
}

describe("lookalike pairs", () => {
  it("blocks both directions while the newer letter is still new", () => {
    const rules = syllables.distractor_rules.lookalikes || [];
    expect(lookalikeBlocked("e", "i", rules, { e: false })).toBe(true);
    expect(lookalikeBlocked("i", "e", rules, { e: false })).toBe(true);
    expect(lookalikeBlocked("b", "d", rules, { b: false })).toBe(true);
    expect(lookalikeBlocked("d", "b", rules, { b: false })).toBe(true);
    expect(lookalikeBlocked("q", "p", rules, { q: false })).toBe(true);
    expect(lookalikeBlocked("m", "n", rules, { m: false })).toBe(true);
    expect(lookalikeBlocked("e", "i", rules, { e: true })).toBe(false);
    expect(lookalikeBlocked("q", "p", rules, { q: true })).toBe(false);
  });

  it("e does not show i until e's mini-test is passed", () => {
    const fresh = question("e", { e: false });
    expect(fresh.choices.map((c) => c.id)).not.toContain("i");
    const row = syllables.letters.find((item) => item.letter === "e")!;
    const legal = legalDistractorIds({
      target: row,
      poolThroughIndex: row.index,
      narrowed: false,
      miniPassed: { e: true },
      syllables,
    });
    expect(legal).toContain("i");
  });

  it("m does not show n while m is new, and q does not show p", () => {
    expect(question("m", { m: false }).choices.map((c) => c.id)).not.toContain("n");
    expect(question("q", { q: false }).choices.map((c) => c.id)).not.toContain("p");
    expect(question("b", { b: false }).choices.map((c) => c.id)).not.toContain("d");
  });

  it("the newer letter's mini-test may show the pair before the pass", () => {
    const row = syllables.letters.find((item) => item.letter === "b")!;
    const q = buildSoundQuestion({
      target: row,
      poolThroughIndex: row.index,
      narrowed: false,
      miniPassed: { b: false },
      syllables,
      allowLookalikes: true,
      rng: () => 0.2,
    });
    expect(q.choices.map((c) => c.id)).toContain("d");
  });

  it("after the newer letter is mastered they are preferred", () => {
    for (const pair of [
      ["m", "n"],
      ["q", "p"],
      ["b", "d"],
    ] as const) {
      const row = syllables.letters.find((item) => item.letter === pair[0])!;
      const legal = legalDistractorIds({
        target: row,
        poolThroughIndex: row.index,
        narrowed: false,
        miniPassed: { [pair[0]]: true },
        syllables,
      });
      expect(legal).toContain(pair[1]);
      const q = buildSoundQuestion({
        target: row,
        poolThroughIndex: row.index,
        narrowed: false,
        miniPassed: { [pair[0]]: true },
        syllables,
        rng: () => 0.3,
      });
      expect(q.choices.map((c) => c.id)).toContain(pair[1]);
    }
  });
});
