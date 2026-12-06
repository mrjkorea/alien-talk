import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { backdropFor, frameAt, isLetterCard, NEUTRAL_BACKGROUND, parseTrack, sliceOf, wordFile, type KaraokeTrack } from "../src/game/karaoke";

describe("karaoke spec", () => {
  it("reads a chant and lights one word at a time with its own picture", () => {
    const data = JSON.parse(readFileSync(new URL("../public/assets/karaoke/a.json", import.meta.url), "utf8"));
    const track = parseTrack(data, "missing.mp3");
    expect(track).not.toBeNull();
    const chant = track as KaraokeTrack;
    expect(chant.audio).toBe("audio/chants/chant6_A.mp3");
    expect(chant.lines[0].timing).toBe("measured");
    expect(chant.lines[0].words[0].w).toBe("apple");
    const frame = frameAt(chant, chant.lines[0].words[0].t0 + 0.05);
    expect(frame.word).toBe(0);
    expect(frame.background).toBe("karaoke/img/chant_words/A_apple.jpg");
    expect(frame.background.includes("letter_cards")).toBe(false);
  });

  it("lights one word of a measured song and shows the object only from its word on", () => {
    const data = JSON.parse(readFileSync(new URL("../public/assets/karaoke/songs/01.json", import.meta.url), "utf8"));
    const track = parseTrack(data, "missing.mp3") as KaraokeTrack;
    expect(isLetterCard(track.picBase || "")).toBe(false);
    const line = track.lines[0];
    expect(line.timing).toBe("measured");
    const frame = frameAt(track, line.words[0].t0 + 0.05);
    expect(frame.word).toBe(0);
    // "A is for" plays over a neutral scene; "apple" cuts to the apple and holds into the B line.
    expect(frame.background).toBe(NEUTRAL_BACKGROUND);
    const apple = frameAt(track, line.words[3].t0 + 0.05);
    expect(apple.background).toBe("assets/karaoke/img/chant_words/A_apple.jpg");
    expect(frameAt(track, track.lines[1].words[0].t0 + 0.05).background).toBe("assets/karaoke/img/chant_words/A_apple.jpg");
    expect(backdropFor(track, line)).toBe("assets/karaoke/img/chant_words/A_apple.jpg");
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
