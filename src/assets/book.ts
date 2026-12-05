import type { ManifestEntry, ManifestFile, SyllablesFile } from "../curriculum/types";

const AUDIO_EXT = [".wav", ".m4a", ".mp3", ".webm", ".ogg"];
const IMAGE_EXT = [".png", ".webp", ".jpg"];
const VIDEO_EXT = [".mp4", ".webm"];

export class AssetBook {
  private files = new Set<string>();
  private byId = new Map<string, ManifestEntry>();
  readonly missing: string[] = [];
  readonly requested: string[] = [];
  private miss = new Set<string>();
  private seen = new Set<string>();

  constructor(
    manifest: ManifestFile,
    index: { files?: string[] } | null,
    private base: string,
  ) {
    for (const entry of manifest.entries || []) this.byId.set(entry.id, entry);
    for (const file of index?.files || []) this.files.add(file);
  }

  entry(id: string): ManifestEntry | undefined {
    return this.byId.get(id);
  }

  /** Remember that the game asked for this id. Returns a URL when a file is on disk. */
  note(id: string): string | null {
    if (!this.seen.has(id)) {
      this.seen.add(id);
      this.requested.push(id);
    }
    const url = this.urlFor(id);
    if (!url && !this.miss.has(id)) {
      this.miss.add(id);
      this.missing.push(id);
      console.warn("[alien-talk] missing asset", id);
    }
    return url;
  }

  urlFor(id: string): string | null {
    const entry = this.byId.get(id);
    const folder = folderFor(id, entry);
    const exts = folder === "img" ? IMAGE_EXT : folder === "video" ? VIDEO_EXT : AUDIO_EXT;
    const baseName = String(entry?.file || id).replace(/\.[A-Za-z0-9]+$/, "");
    const names = [baseName];
    if (entry?.file && entry.file !== baseName) names.push(entry.file.replace(/\.[A-Za-z0-9]+$/, ""));
    for (const name of names) {
      for (const ext of exts) {
        const rel = `assets/${folder}/${name}${ext}`;
        if (this.files.has(rel)) return this.base + rel;
      }
    }
    return null;
  }

  slidesFor(letter: string): { imageId: string; lineId: string }[] {
    const images = [...this.byId.values()]
      .filter((entry) => entry.type === "slide_image" && entry.letter === letter)
      .sort((a, b) => Number(a.slide || 0) - Number(b.slide || 0));
    return images.map((image) => {
      const linked = typeof image.linked_line === "string" ? image.linked_line : "";
      const line =
        linked ||
        [...this.byId.values()].find(
          (entry) => entry.type === "slide_line" && entry.letter === letter && entry.slide === image.slide,
        )?.id ||
        "";
      return { imageId: image.id, lineId: line };
    });
  }
}

function folderFor(id: string, entry: ManifestEntry | undefined): "audio" | "img" | "video" {
  const type = entry?.type || "";
  if (type.startsWith("video") || id.startsWith("at_vid_")) return "video";
  if (type.startsWith("art") || type === "slide_image" || id.startsWith("at_img_")) return "img";
  return "audio";
}

/** Every id the engine is built to ask for, including stand-ins for letters not in the manifest yet. */
export function plannedAssetIds(manifest: ManifestFile, syllables: SyllablesFile, songs: string[]): string[] {
  const ids = new Set<string>();
  for (const entry of manifest.entries || []) ids.add(entry.id);
  for (const entry of syllables.letters) {
    ids.add(entry.sound_asset);
    ids.add(entry.game_call_asset);
    ids.add(`at_sound_${entry.letter}`);
    ids.add(`at_name_${entry.letter}`);
    ids.add(`at_rap_${entry.letter}`);
    ids.add(`at_line_rapintro_${entry.letter}`);
    for (const syl of (entry.vc || []).concat(entry.cvc || [])) ids.add(`at_syl_${syl}`);
    ids.add(`at_vid_g${entry.group}`);
    ids.add(`at_line_alien_g${entry.group}`);
  }
  ids.add("at_vid_opening");
  ids.add("at_vid_ending");
  ids.add("at_line_alien_beep");
  for (const style of songs) ids.add(`at_song_${style}`);
  const games = ["dodgeball", "tag", "simon", "hide", "hopscotch"];
  for (const game of games) ids.add(`at_vid_shout_${game}`);
  return [...ids].sort();
}
