import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Curriculum2D } from "../src/game/curriculum2d";
import type { SyllablesFile } from "../src/curriculum/types";

const syl = JSON.parse(readFileSync("data/at_syllables.json", "utf8")) as SyllablesFile;

describe("2D games run on the curriculum", () => {
  for (const focus of syl.order) {
    it(`letter ${focus}: only taught letters, legal choices, review mix`, () => {
      const idx = syl.order.indexOf(focus) + 1;
      const taught = new Set(syl.order.slice(0, idx));
      const review = syl.order.slice(0, idx - 1).reverse();
      const cur = new Curriculum2D(syl, focus, {}, review);
      const items = Array.from({ length: 40 }, () => cur.next());
      for (const it of items) {
        for (const ch of it.call) expect(taught.has(ch)).toBe(true);
        for (const c of it.choices) if (c !== "beep") expect(taught.has(c)).toBe(true);
        expect(it.choices).toContain(it.target);
        expect(it.choices.length).toBeGreaterThanOrEqual(2);
        // heard letters are never wrong choices
        for (const c of it.choices) if (!it.correct.includes(c) && c !== "beep") expect(it.call.includes(c)).toBe(false);
        if (!it.review) expect(it.target).toBe(focus);
      }
      if (idx > 1) {
        const share = items.filter((i) => i.review).length / items.length;
        expect(share).toBeGreaterThan(0.15);
        expect(share).toBeLessThan(0.45);
      }
      const simon = Array.from({ length: 20 }, () => cur.nextSimon());
      for (const s of simon) if (s.call !== "beep") for (const ch of s.call) expect(taught.has(ch)).toBe(true);
      const inv = cur.inventory();
      // eslint-disable-next-line no-console
      console.log(focus, "target pool", inv.target.length, inv.target.join(" "));
    });
  }
});
