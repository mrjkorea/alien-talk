import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { backdropFor, frameAt, isLetterCard, parseTrack, sliceOf, wordFile, type KaraokeTrack } from "../src/game/karaoke";

describe("karaoke spec", () => {
  it("reads a chant and lights the whole line when the timing is estimated", () => {
    const data = JSON.parse(readFileSync(new URL("../public/assets/karaoke/a.json", import.meta.url), "utf8"));
    const track = parseTrack(data, "missing.mp3");
    expect(track).not.toBeNull();
    const chant = track as KaraokeTrack;
    expect(chant.audio).toBe("audio/chants/chant6_A.mp3");
    expect(chant.lines[0].timing).toBe("estimated");
    expect(chant.lines[0].words[0].w).toBe("apple");
    const frame = frameAt(chant, chant.lines[0].t0 + 0.2);
    expect(frame.word).toBe(-1);
    expect(frame.background).toBe("karaoke/img/chant_words/A_apple.jpg");
    expect(frame.background.includes("letter_cards")).toBe(false);
  });

  it("lights one word of a measured song and refuses the letter card", () => {
    const data = JSON.parse(readFileSync(new URL("../public/assets/karaoke/songs/01.json", import.meta.url), "utf8"));
    const track = parseTrack(data, "missing.mp3") as KaraokeTrack;
    expect(isLetterCard(track.picBase || "")).toBe(true);
    const line = track.lines[0];
    expect(line.timing).toBe("measured");
    const frame = frameAt(track, line.words[0].t0 + 0.05);
    expect(frame.word).toBe(0);
    expect(frame.background).toBe("assets/img/at_img_sl_a_01.jpg");
    expect(backdropFor(track, line)).toBe("assets/img/at_img_sl_a_01.jpg");
    const between = frameAt(track, line.t0 - 1);
    expect(between.word).toBe(-2);
  });

  it("names word files and keeps a line slice ahead of the next line", () => {
    expect(wordFile("Apple,")).toBe("audio/words/apple.mp3");
    expect(wordFile("A")).toBe("audio/words/a.mp3");
    const line = { t0: 10, t1: 12, text: "A", words: [], timing: "measured" };
    const next = { t0: 12.2, t1: 14, text: "B", words: [], timing: "measured" };
    expect(sliceOf(line, next)).toEqual({ start: 9.95, end: 12.16 });
  });
});
