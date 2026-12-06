import { describe, expect, it } from "vitest";
import { AssetBook } from "../src/assets/book";
import type { ManifestFile } from "../src/curriculum/types";

const empty = { entries: [] } as ManifestFile;

describe("letter names and slideshow stills", () => {
  it("plays either letter-name id from whichever file is present", () => {
    const named = new AssetBook(empty, { files: ["assets/audio/at_name_a.mp3"] }, "/alien-talk/");
    expect(named.note("at_name_a")).toBe("/alien-talk/assets/audio/at_name_a.mp3");
    expect(named.note("at_vo_lettername_a")).toBe("/alien-talk/assets/audio/at_name_a.mp3");

    const voiced = new AssetBook(empty, { files: ["assets/audio/at_vo_lettername_q.mp3"] }, "/alien-talk/");
    expect(voiced.note("at_name_q")).toBe("/alien-talk/assets/audio/at_vo_lettername_q.mp3");
    expect(voiced.note("at_vo_lettername_q")).toBe("/alien-talk/assets/audio/at_vo_lettername_q.mp3");
  });

  it("resolves a slideshow still when the jpg is in the build, and stays empty when it is not", () => {
    const book = new AssetBook(empty, { files: ["assets/img/at_img_sl_b_01.jpg"] }, "/alien-talk/");
    expect(book.note("at_img_sl_b_01")).toBe("/alien-talk/assets/img/at_img_sl_b_01.jpg");
    expect(book.note("at_img_sl_z_01")).toBeNull();
  });
});
