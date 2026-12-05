import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildNameQuestion, buildSoundQuestion, isCorrectChoice } from "../src/curriculum/questions";
import type { SyllablesFile } from "../src/curriculum/types";

const syllables = JSON.parse(readFileSync(new URL("../data/at_syllables.json", import.meta.url), "utf8")) as SyllablesFile;

function sound(target: string) {
  const row = syllables.letters.find((item) => item.letter === target)!;
  let n = 5;
  return buildSoundQuestion({
    target: row,
    poolThroughIndex: row.index,
    narrowed: false,
    miniPassed: {},
    syllables,
    rng: () => {
      n = (n * 16807) % 2147483647;
      return (n - 1) / 2147483646;
    },
  });
}

describe("c and k share a sound", () => {
  it("either counts as correct and they are never each other's distractor", () => {
    const c = sound("c");
    const k = sound("k");
    expect(c.choices.map((choice) => choice.id)).not.toContain("k");
    expect(k.choices.map((choice) => choice.id)).not.toContain("c");
    expect(c.correct.sort()).toEqual(["c", "k"]);
    expect(k.correct.sort()).toEqual(["c", "k"]);
    expect(isCorrectChoice(c, "c")).toBe(true);
    expect(isCorrectChoice(c, "k")).toBe(true);
    expect(isCorrectChoice(c, "t")).toBe(false);
  });

  it("name mode treats c and k as different names", () => {
    const q = buildNameQuestion("c", () => 0);
    expect(q.mode).toBe("name");
    expect(q.choices.map((choice) => choice.id).sort()).toEqual(["a", "b", "c"]);
    expect(q.correct).toEqual(["c"]);
    expect(q.assetId).toBe("at_name_c");
    expect(isCorrectChoice(q, "k")).toBe(false);
  });

  it("name-mode level N is exactly the letters A through N", () => {
    const q = buildNameQuestion("f", () => 0.2);
    expect(new Set(q.choices.map((choice) => choice.id))).toEqual(new Set(["a", "b", "c", "d", "e", "f"]));
    expect(q.choices).toHaveLength(6);
  });
});
