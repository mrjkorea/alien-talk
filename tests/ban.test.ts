import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { idsForLetter, plannedAssetIds, syllableAssetId } from "../src/assets/book";
import type { ManifestEntry, ManifestFile, SyllablesFile } from "../src/curriculum/types";

const syllables = JSON.parse(readFileSync(new URL("../data/at_syllables.json", import.meta.url), "utf8")) as SyllablesFile;
const index = JSON.parse(readFileSync(new URL("../data/at_manifest.json", import.meta.url), "utf8")) as ManifestFile;
const songs = JSON.parse(readFileSync(new URL("../data/songs.json", import.meta.url), "utf8")) as { styles: string[] };

function partEntries(): ManifestEntry[] {
  const out: ManifestEntry[] = [];
  for (const info of Object.values(index.parts || {})) {
    const part = JSON.parse(readFileSync(new URL(`../data/${info.file}`, import.meta.url), "utf8")) as ManifestFile;
    out.push(...(part.entries || []));
  }
  return out;
}

const manifest: ManifestFile = { ...index, entries: partEntries() };

function spellings(): string[] {
  const out: string[] = [];
  for (const letter of syllables.letters) {
    out.push(letter.game_call);
    for (const syl of letter.vc || []) out.push(syl);
    for (const syl of letter.cvc || []) out.push(syl);
    for (const call of letter.calls || []) out.push(call.syl);
  }
  return out;
}

describe("the banned syllable", () => {
  it("fails if as ever appears as a syllable or an asset id", () => {
    for (const syl of spellings()) expect(syl).not.toBe("as");
    const ipa = (syllables as { syllable_ipa?: Record<string, string> }).syllable_ipa || {};
    expect(Object.keys(ipa)).not.toContain("as");
    for (const entry of manifest.entries || []) {
      expect(entry.id).not.toBe("at_syl_as");
      const shows = entry.shows;
      if (Array.isArray(shows)) expect(shows).not.toContain("as");
      const tokens = entry.ipa_tokens;
      if (tokens && typeof tokens === "object") expect(Object.keys(tokens as object)).not.toContain("as");
      if (typeof entry.script === "string") expect(entry.script).not.toContain("{as}");
    }
    expect(syllableAssetId("as")).toBeNull();
    const planned = plannedAssetIds(manifest, syllables, songs.styles);
    expect(planned).not.toContain("at_syl_as");
    expect(planned).toContain("at_syl_sas");
    for (const letter of "abcdefghijklmnopqrstuvwxyz") {
      expect(idsForLetter(manifest, syllables, letter)).not.toContain("at_syl_as");
    }
  });

  it("keeps 198 syllables and calls s sas", () => {
    expect(new Set(spellings().filter((syl) => syl.length > 1 || ! "aeiou".includes(syl))).size).toBe(198);
    const unique = new Set<string>();
    for (const letter of syllables.letters) {
      for (const syl of (letter.vc || []).concat(letter.cvc || [])) unique.add(syl);
      for (const call of letter.calls || []) unique.add(call.syl);
    }
    expect(unique.size).toBe(198);
    expect(syllables.letters.find((row) => row.letter === "s")?.game_call).toBe("sas");
  });
});

describe("split manifest", () => {
  it("keeps the index free of entries and loads 1056 rows from the parts", () => {
    expect(index.entries).toBeUndefined();
    expect(Object.keys(index.parts || {}).sort()).toEqual(["final", "g1", "g2", "g3", "g4", "g5", "shared"]);
    expect(manifest.entries).toHaveLength(1056);
    const ids = new Set((manifest.entries || []).map((entry) => entry.id));
    expect(ids.size).toBe(1056);
    for (const letter of "abcdefghijklmnopqrstuvwxyz") {
      expect(ids.has(`at_name_${letter}`)).toBe(true);
      expect(ids.has(`at_rap_${letter}`)).toBe(true);
      expect(ids.has(`at_line_rapintro_${letter}`)).toBe(true);
    }
    for (const group of [1, 2, 3, 4, 5]) {
      expect(ids.has(`at_vid_g${group}`)).toBe(true);
      expect(ids.has(`at_line_alien_g${group}`)).toBe(true);
    }
    expect(ids.has("at_vid_g5")).toBe(true);
    expect(ids.has("at_line_g5_meaning")).toBe(true);
    expect(ids.has("at_line_g5_reaction")).toBe(true);
    expect(ids.has("at_vid_ending")).toBe(true);
    for (const style of songs.styles) expect(ids.has(`at_song_${style}`)).toBe(true);
  });
});

describe("song ids", () => {
  it("uses the owner's ten styles", () => {
    expect(songs.styles).toEqual([
      "rap",
      "opera",
      "kpop",
      "country",
      "rock",
      "reggae",
      "jazzswing",
      "disco",
      "marchingband",
      "lullaby",
    ]);
    const planned = plannedAssetIds(manifest, syllables, songs.styles);
    for (const style of songs.styles) expect(planned).toContain(`at_song_${style}`);
    expect(planned).not.toContain("at_song_bounce");
    expect(planned).not.toContain("at_song_clap");
  });
});
