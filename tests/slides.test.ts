import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("slideshow first line", () => {
  it("calls the small letter the one you see most, and the big one the capital", () => {
    const files = readdirSync(new URL("../data", import.meta.url)).filter((name) => name.startsWith("at_manifest_g"));
    const wrong = "The small one is its capital";
    const right = "The small one is the one you will see the most. The big one is its capital.";
    let meet = 0;
    for (const name of files) {
      const text = readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8");
      expect(text).not.toContain(wrong);
      const rows = text.split("\n").filter((line) => line.includes('"slot": "meet"') || line.includes('"slide": 1'));
      for (const line of text.split("\n")) {
        if (!line.includes('"type": "slide_line"') || !line.includes('"slide": 1,')) continue;
        expect(line).toContain(right);
        meet += 1;
      }
      expect(rows.length).toBeGreaterThan(0);
    }
    expect(meet).toBe(26);
  });
});
