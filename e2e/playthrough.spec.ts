import { expect, test } from "@playwright/test";

test("plays all 26 letters, five games, the mini-test, and the story videos", async ({ page }) => {
  test.setTimeout(2_400_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (/favicon/i.test(msg.text())) return;
    errors.push(msg.text());
  });
  await page.goto("/alien-talk/?playthrough=1&debug=1&tts=0");
  const progress = setInterval(() => {
    void page
      .evaluate(() => {
        const at = (window as unknown as { __AT?: { mode?: string; focus?: string; game?: string; videos?: string[] } }).__AT;
        return at ? `${at.mode} ${at.focus} ${at.game} videos ${at.videos?.length ?? 0}` : "booting";
      })
      .then((line) => console.log(line))
      .catch(() => undefined);
  }, 8000);
  try {
  await page.waitForFunction(
    () => {
      const at = (window as unknown as { __AT?: { mode?: string; focus?: string } }).__AT;
      return at?.mode === "bonus" && at.focus === "q";
    },
    null,
    { timeout: 1_800_000 },
  );
  } finally {
    clearInterval(progress);
  }
  const report = await page.evaluate(() => {
    const at = (window as unknown as { __AT?: { videos?: string[]; videoErrors?: string[] } }).__AT;
    return { videos: at?.videos || [], videoErrors: at?.videoErrors || [] };
  });
  expect(report.videoErrors).toEqual([]);
  for (const id of [
    "at_vid_opening_s01",
    "at_vid_opening_s09b",
    "at_vid_opening_s13",
    "at_vid_shout_dodgeball",
    "at_vid_shout_tag",
    "at_vid_shout_simon",
    "at_vid_shout_hide",
    "at_vid_shout_hopscotch",
    "at_vid_g1_s01",
    "at_vid_g1_s02",
    "at_vid_g5_s01",
    "at_vid_g5_s02",
    "at_vid_ending_s00",
    "at_vid_ending_s05",
  ]) {
    expect(report.videos).toContain(id);
  }
  expect(errors).toEqual([]);
});
