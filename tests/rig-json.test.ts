import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const cast = ["amy", "ben", "mia", "sam", "alien", "zoey"];

describe("cut-out rigs", () => {
  for (const who of cast) {
    it(`${who}: every part has a PNG and a parent in the same view`, () => {
      const rig = JSON.parse(readFileSync(path.join(root, "data", `at_rig_${who}.json`), "utf8"));
      expect(rig.character).toBe(who);
      for (const [view, entry] of Object.entries<any>(rig.views)) {
        if (entry.alias_of) {
          expect(rig.views[entry.alias_of]?.parts?.length, `${who} ${view} alias`).toBeGreaterThan(0);
          continue;
        }
        const ids = new Set(entry.parts.map((p: any) => p.id));
        for (const part of entry.parts) {
          expect(existsSync(path.join(root, "public", "assets", "img", `${part.id}.png`)), part.id).toBe(true);
          if (part.parent) expect(ids.has(part.parent), `${part.id} parent`).toBe(true);
          expect(part.id.startsWith(`at_img_spr_${who}_${view}_`)).toBe(true);
        }
        expect(entry.parts.filter((p: any) => !p.parent).length).toBe(1);
      }
    });
  }
});
