import { startDirector } from "./director";

/** Three.js loads with the director, after the curriculum JSON. */
export function startGame(host: HTMLElement): { go(name: string): void } {
  return startDirector(host);
}
