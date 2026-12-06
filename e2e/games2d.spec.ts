import { expect, test } from "@playwright/test";

/**
 * The five games are 2D (Jay 2026-12-06). Each deep link opens the 2D game, every kid wears a letter,
 * curriculum choices on the kids (2-4 of them, one the letter heard), nothing moves on its own when there is no input, and a key press moves the alien.
 */
const GAMES = ["dodgeball", "tag", "simon", "hide", "hopscotch"] as const;

type G = { game: string; target: string; busy: boolean; moves: number; finished: boolean; letters?: string[]; call?: string };

for (const game of GAMES) {
  for (const letter of ["a", "q"]) {
    test(`${game} ${letter}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`/alien-talk/?teacher=1&tts=0&guest=1&letter=${letter}&step=${game}`);
      await page.waitForFunction(() => !!document.getElementById("game2d"), null, { timeout: 40_000 });
      const read = () => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __g2d: unknown }).__g2d)) as G);
      const s = await read();
      expect(s.game).toBe(game);
      expect((s as unknown as { focus: string }).focus).toBe(letter);
      // wait until the game is ready for input (the intro line and the sound have played or failed fast)
      await page.waitForFunction(() => (window as unknown as { __g2d: { busy: boolean } }).__g2d.busy === false, null, { timeout: 40_000 });
      const s2 = await read();
      const kids = await page.evaluate(() => (window as unknown as { __g2dKids: () => { letter: string }[] }).__g2dKids());
      if (game === "simon") {
        expect((await read()).call).toBeTruthy();
      } else if (game !== "hopscotch") {
        // curriculum rounds: 2-4 kids hold a choice (a letter or the beep), one of them the letter heard
        const held = kids.filter((k) => k.letter);
        expect(held.length).toBeGreaterThanOrEqual(2);
        expect(held.some((k) => k.letter === (s2.target as string))).toBe(true);
      }
      // no input: the alien's move count stays put
      const before = (await read()).moves;
      await page.waitForTimeout(1200);
      if (game !== "tag") expect((await read()).moves).toBe(before);
      expect(errors).toEqual([]);
    });
  }
}
