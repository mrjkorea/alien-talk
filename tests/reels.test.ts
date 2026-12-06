import { describe, expect, it } from "vitest";
import { ENDING_SHOTS, OPENING_SHOTS, everyVideo, reel } from "../src/game/story-reels";

describe("story reels", () => {
  it("plays the opening through s13, with s09b between s09 and s10", () => {
    expect(OPENING_SHOTS[0]).toBe("at_vid_opening_s01");
    expect(OPENING_SHOTS.at(-1)).toBe("at_vid_opening_s13");
    const b = OPENING_SHOTS.indexOf("at_vid_opening_s09b");
    expect(OPENING_SHOTS[b - 1]).toBe("at_vid_opening_s09");
    expect(OPENING_SHOTS[b + 1]).toBe("at_vid_opening_s10");
    expect(OPENING_SHOTS).toHaveLength(14);
  });

  it("plays two shots for each group and the ending from s00", () => {
    expect(reel("g1")).toEqual(["at_vid_g1_s01", "at_vid_g1_s02"]);
    expect(reel("g5")).toEqual(["at_vid_g5_s01", "at_vid_g5_s02"]);
    expect(ENDING_SHOTS[0]).toBe("at_vid_ending_s00");
    expect(ENDING_SHOTS.at(-1)).toBe("at_vid_ending_s05");
  });

  it("lists every video the teacher panel links", () => {
    const ids = everyVideo().map((row) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(35);
    expect(ids).toContain("at_vid_shout_hide");
    expect(ids).toContain("at_vid_ending_s00");
  });
});
