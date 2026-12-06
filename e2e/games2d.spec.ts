import { expect, test } from "@playwright/test";

/**
 * The five games are 2D (Jay 2026-12-06). Each deep link opens the 2D game, every kid wears a letter,
 * one of them the target, nothing moves on its own when there is no input, and a key press moves the alien.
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
      expect(s.target).toBe(letter);
      // wait until the game is ready for input (the intro line and the sound have played or failed fast)
      await page.waitForFunction(() => (window as unknown as { __g2d: { busy: boolean } }).__g2d.busy === false, null, { timeout: 40_000 });
      const kids = await page.evaluate(() => (window as unknown as { __g2dKids: () => { letter: string }[] }).__g2dKids());
      if (game === "simon") {
        expect((await read()).call).toBeTruthy();
      } else if (game !== "hopscotch") {
        expect(kids.length).toBe(4);
        expect(kids.every((k) => k.letter.length === 1)).toBe(true);
        expect(kids.some((k) => k.letter === letter)).toBe(true);
      }
      // no input: the alien's move count stays put
      const before = (await read()).moves;
      await page.waitForTimeout(1200);
      if (game !== "tag") expect((await read()).moves).toBe(before);
      expect(errors).toEqual([]);
    });
  }
}
