import { loadRigs } from "./characters/sprites";
import "./style.css";
import { AssetBook } from "./assets/book";
import { AudioBus } from "./audio/bus";
import { loadTranslations, setLocale } from "./i18n";
import { bindChrome } from "./game/chrome";
import { replaceProgress, save, setLocaleApply, world } from "./game/world";
import { bootStudyWorld, pullAccountProgress, readStoredProgress } from "./studyworld/adapter";
import type { ManifestFile, SyllablesFile } from "./curriculum/types";

async function loadJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  return (await res.json()) as T;
}

async function main(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  world.debug = params.get("debug") === "1";
  setLocaleApply((code) => setLocale(code));
  world.session = await bootStudyWorld();
  const base = import.meta.env.BASE_URL;
  await loadTranslations(base + "i18n/at_ui_strings_to_translate.json");
  const [manifest, syllables, songs, index] = await Promise.all([
    loadJson<ManifestFile>(base + "data/at_manifest.json"),
    loadJson<SyllablesFile>(base + "data/at_syllables.json"),
    loadJson<{ styles: string[] }>(base + "data/songs.json"),
    loadJson<{ files?: string[] }>(base + "asset-index.json").catch(() => ({ files: [] as string[] })),
  ]);
  world.manifest = manifest;
  world.syllables = syllables;
  world.songs = songs.styles || [];
  world.book = new AssetBook(manifest, index, base);
  await loadRigs(base);
  await world.book.ensurePart("shared");
  world.audio = new AudioBus(world.book);
  world.focus = syllables.order[0] || "a";
  const local = readStoredProgress(world.session);
  const merged = await pullAccountProgress(world.session, local);
  replaceProgress(merged);
  setLocale(merged.locale || "en");
  save();

  const { startGame } = await import("./game/boot");
  const game = startGame();
  bindChrome(() => {
    const live = game.scene.getScenes(true);
    return live[live.length - 1] || null;
  });
  window.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
  });
}

void main().catch((error) => {
  const caption = document.getElementById("caption");
  if (caption) caption.textContent = "Could not load the game data.";
  console.error(error);
});
