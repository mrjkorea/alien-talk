/** Shot order for the story videos that actually exist. The concatenated reels in the manifest were never delivered. */

const opening = (name: string) => `at_vid_opening_${name}`;
const group = (which: string, name: string) => `at_vid_${which}_${name}`;
const ending = (name: string) => `at_vid_ending_${name}`;

export const OPENING_SHOTS = [
  "s01",
  "s02",
  "s03",
  "s04",
  "s05",
  "s06",
  "s07",
  "s08",
  "s09",
  "s09b",
  "s10",
  "s11",
  "s12",
  "s13",
].map(opening);

export const GROUP_SHOTS: Record<string, string[]> = {
  g1: ["s01", "s02"].map((name) => group("g1", name)),
  g2: ["s01", "s02"].map((name) => group("g2", name)),
  g3: ["s01", "s02"].map((name) => group("g3", name)),
  g4: ["s01", "s02"].map((name) => group("g4", name)),
  g5: ["s01", "s02"].map((name) => group("g5", name)),
};

export const ENDING_SHOTS = ["s00", "s01", "s02", "s03", "s04", "s05"].map(ending);

export const SHOUT_IDS = ["dodgeball", "tag", "simon", "hide", "hopscotch"].map((game) => `at_vid_shout_${game}`);

export function reel(which: string): string[] | null {
  if (which === "opening") return OPENING_SHOTS;
  if (which === "ending") return ENDING_SHOTS;
  return GROUP_SHOTS[which] ?? null;
}

export function everyVideo(): { id: string; group: string }[] {
  const rows: { id: string; group: string }[] = [];
  for (const id of OPENING_SHOTS) rows.push({ id, group: "opening" });
  for (const id of SHOUT_IDS) rows.push({ id, group: "shout" });
  for (const which of ["g1", "g2", "g3", "g4", "g5"]) {
    for (const id of GROUP_SHOTS[which]) rows.push({ id, group: which });
  }
  for (const id of ENDING_SHOTS) rows.push({ id, group: "ending" });
  return rows;
}
