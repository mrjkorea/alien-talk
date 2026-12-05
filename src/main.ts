import "./style.css";
import Phaser from "phaser";
import { AssetBook } from "./assets/book";
import { AudioBus } from "./audio/bus";
import { setLocale } from "./i18n";
import { bindChrome } from "./game/chrome";
import { BonusScene, CelebrateScene, MapScene, PickScene, RapScene, ShoutScene, SlidesScene, StoryScene, TapScene } from "./game/flow-scenes";
import { PlayScene } from "./game/play-scene";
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
  const base = import.meta.env.BASE_URL;
  world.session = await bootStudyWorld();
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
  world.audio = new AudioBus(world.book);
  world.focus = syllables.order[0] || "a";
  const local = readStoredProgress(world.session);
  const merged = await pullAccountProgress(world.session, local);
  replaceProgress(merged);
  setLocale(merged.locale || "en");
  save();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    backgroundColor: "#8ecae6",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: 1920,
      height: 1080,
    },
    fps: { target: 60, forceSetTimeOut: false },
    input: { keyboard: true, mouse: true, touch: true },
    scene: [TapScene, MapScene, SlidesScene, RapScene, PickScene, ShoutScene, PlayScene, CelebrateScene, StoryScene, BonusScene],
    audio: { noAudio: true },
    banner: false,
  });
  bindChrome(() => game.scene.getScenes(true)[0] || null);
  window.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
  });
}

void main().catch((error) => {
  const caption = document.getElementById("caption");
  if (caption) caption.textContent = "Could not load the game data.";
  console.error(error);
});
