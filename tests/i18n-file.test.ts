import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const LANGS = ["en", "ko", "zh-Hans", "ja", "es", "hi", "de", "vi", "pt-BR", "id", "fr", "ar", "tr", "it", "pl"];

describe("translator file", () => {
  it("has every key in all 15 languages, with English filled", () => {
    const file = JSON.parse(
      readFileSync(new URL("../public/i18n/at_ui_strings_to_translate.json", import.meta.url), "utf8"),
    ) as { languages: string[]; strings: Record<string, Record<string, string>> };
    expect(file.languages).toEqual(LANGS);
    const keys = Object.keys(file.strings);
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) {
      expect(file.strings[key].en.length).toBeGreaterThan(0);
      expect(Object.keys(file.strings[key]).sort()).toEqual([...LANGS].sort());
    }
    expect(file.strings.tap_start.ko).toBe("탭해서 시작");
    expect(file.strings.tap_start["zh-Hans"]).toBe("点击开始");
    expect(file.strings.teacher_videos.en).toBe("Videos");
    for (const key of keys) {
      for (const lang of LANGS) expect(file.strings[key][lang].trim().length).toBeGreaterThan(0);
    }
  });
});
