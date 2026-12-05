import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildNameQuestion, buildSoundQuestion, spellChoice } from "../src/curriculum/questions";
import type { LetterEntry, SyllablesFile } from "../src/curriculum/types";
import { letterDisc } from "../src/render/cast";
import { chalkLabel } from "../src/render/scenery";

const syllables = JSON.parse(readFileSync(new URL("../data/at_syllables.json", import.meta.url), "utf8")) as SyllablesFile;

function letter(id: string): LetterEntry {
  const found = syllables.letters.find((row) => row.letter === id);
  if (!found) throw new Error("missing " + id);
  return found;
}

describe("mixed-case phonics letters", () => {
  it("keeps the spelling it is given", () => {
    expect(letterDisc("A")).toBe("A");
    expect(letterDisc("sat")).toBe("sat");
    expect(letterDisc("Sas")).toBe("Sas");
    expect(letterDisc("beep")).toBe("beep");
    expect(chalkLabel("Sat")).toBe("Sat");
    expect(chalkLabel("am")).toBe("am");
    expect(chalkLabel("beep")).toBe("beep");
  });

  it("spells a call as title case or lowercase", () => {
    expect(spellChoice("sat", () => 0.1)).toBe("Sat");
    expect(spellChoice("sat", () => 0.9)).toBe("sat");
    expect(spellChoice("a", () => 0.1)).toBe("A");
    expect(spellChoice("s", () => 0.9)).toBe("s");
    expect(spellChoice("beep", () => 0)).toBe("beep");
  });

  it("never shows both cases of one call in the same round", () => {
    let n = 4;
    const rng = () => {
      n = (n * 16807) % 2147483647;
      return (n - 1) / 2147483646;
    };
    const question = buildSoundQuestion({
      target: letter("t"),
      poolThroughIndex: letter("t").index,
      narrowed: false,
      miniPassed: {},
      syllables,
      rng,
    });
    const folded = question.choices.map((choice) => choice.label.toLowerCase());
    expect(new Set(folded).size).toBe(folded.length);
    for (const choice of question.choices) {
      if (choice.id === "beep") {
        expect(choice.label).toBe("beep");
        continue;
      }
      const call = letter(choice.id).game_call.toLowerCase();
      const titled = call.charAt(0).toUpperCase() + call.slice(1);
      expect([call, titled]).toContain(choice.label);
    }
    const names = buildNameQuestion("d", () => 0.2);
    const nameFold = names.choices.map((choice) => choice.label.toLowerCase());
    expect(new Set(nameFold).size).toBe(nameFold.length);
    expect(names.choices.map((choice) => choice.id).sort()).toEqual(["a", "b", "c", "d"]);
  });
});
