import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pickPrompt, promptOptions } from "../src/curriculum/questions";
import type { LetterEntry, SyllablesFile } from "../src/curriculum/types";

const syllables = JSON.parse(readFileSync(new URL("../data/at_syllables.json", import.meta.url), "utf8")) as SyllablesFile;

function letter(id: string): LetterEntry {
  const found = syllables.letters.find((row) => row.letter === id);
  if (!found) throw new Error("missing " + id);
  return found;
}

describe("later prompts", () => {
  it("keeps it, ot, and et for t, and us for s, and does not invent a-s", () => {
    expect(promptOptions(letter("t"), 3).map((prompt) => prompt.text)).toEqual(["at", "sat", "tat", "tas"]);
    expect(promptOptions(letter("t"), 13).map((prompt) => prompt.text)).toEqual(
      expect.arrayContaining(["at", "it", "ot", "et"]),
    );
    expect(promptOptions(letter("s"), 14).map((prompt) => prompt.text)).toContain("us");
    expect(promptOptions(letter("s"), 14).map((prompt) => prompt.text)).not.toContain("as");
  });

  it("speaks a later prompt instead of the first one", () => {
    const order = syllables.order;
    const early = pickPrompt(letter("t"), 3, order, () => 0);
    expect(early.text).toBe("tat");
    expect(early.assetId).toBe("at_syl_tat");
    const ot = pickPrompt(letter("t"), letter("o").index, order, () => 0.99);
    expect(ot.text).not.toBe("at");
    expect(["it", "ot", "sat", "tat", "tas"]).toContain(ot.text);
    const us = promptOptions(letter("s"), letter("u").index).find((prompt) => prompt.text === "us");
    expect(us?.assetId).toBe("at_syl_us");
  });
});
