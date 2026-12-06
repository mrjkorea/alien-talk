import type { LetterEntry, ManifestEntry, ManifestFile, SyllablesFile } from "../curriculum/types";

/** The syllable spelled a-s is banned. Nothing may mint at_syl_as. */
export const BANNED_SYLLABLE = "as";

export function syllableAssetId(syl: string): string | null {
  const spelling = String(syl || "").toLowerCase();
  if (!spelling || spelling === BANNED_SYLLABLE) return null;
  return `at_syl_${spelling}`;
}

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

  private partFile = new Map<string, string>();
  private loaded = new Set<string>();
  private inflight = new Map<string, Promise<void>>();

  constructor(
    manifest: ManifestFile,
    index: { files?: string[] } | null,
    private base: string,
  ) {
    this.ingest(manifest.entries || []);
    for (const [name, info] of Object.entries(manifest.parts || {})) {
      if (info?.file) this.partFile.set(name, info.file);
    }
    for (const file of index?.files || []) this.files.add(file);
  }

  /**
   * Fetch one manifest part (shared, g1–g5, or final) the first time that
   * group is opened. Later calls reuse the same request.
   */
  ensurePart(name: string): Promise<void> {
    if (this.loaded.has(name)) return Promise.resolve();
    const pending = this.inflight.get(name);
    if (pending) return pending;
    const job = this.fetchPart(name);
    this.inflight.set(name, job);
    return job;
  }

  private async fetchPart(name: string): Promise<void> {
    const file = this.partFile.get(name) || `at_manifest_${name}.json`;
    const res = await fetch(this.base + "data/" + file);
    if (!res.ok) throw new Error(file);
    const data = (await res.json()) as ManifestFile;
    this.ingest(data.entries || []);
    this.loaded.add(name);
    this.inflight.delete(name);
  }

  private ingest(entries: ManifestEntry[]): void {
    for (const entry of entries) this.byId.set(entry.id, entry);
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
    // Letter names ship as at_name_a and at_vo_lettername_a. Either id plays the file we have.
    const letter = baseName.match(/^(?:at_name_|at_vo_lettername_)([a-z])$/)?.[1];
    if (letter) {
      names.push(`at_name_${letter}`, `at_vo_lettername_${letter}`);
    }
    for (const name of names) {
      for (const ext of exts) {
        const rel = `assets/${folder}/${name}${ext}`;
        if (this.files.has(rel)) return this.base + rel;
      }
    }
    return null;
  }

  /** Picture files for one letter. Other letters are not included. */
  letterImages(syllables: SyllablesFile | null, letter: string): { id: string; url: string }[] {
    const jobs: { id: string; url: string }[] = [];
    for (const id of idsForLetter(this.manifest(), syllables, letter)) {
      const url = this.urlFor(id);
      if (!url || !url.includes("/img/")) continue;
      jobs.push({ id, url });
    }
    return jobs;
  }

  private manifest(): ManifestFile {
    return { entries: [...this.byId.values()] };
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
    for (const syl of (entry.vc || []).concat(entry.cvc || [])) {
      const id = syllableAssetId(syl);
      if (id) ids.add(id);
    }
    for (const call of entry.calls || []) {
      const id = syllableAssetId(call.syl);
      if (id) ids.add(id);
    }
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

/** Ids that belong to one letter: its manifest rows plus its sounds and syllables. */
export function idsForLetter(manifest: ManifestFile, syllables: SyllablesFile | null, letter: string): string[] {
  const ids = new Set<string>();
  for (const entry of manifest.entries || []) {
    if (entry.letter === letter) ids.add(entry.id);
  }
  const row: LetterEntry | undefined = syllables?.letters.find((item) => item.letter === letter);
  if (row) {
    ids.add(row.sound_asset);
    ids.add(row.game_call_asset);
    ids.add(`at_sound_${letter}`);
    ids.add(`at_name_${letter}`);
    ids.add(`at_rap_${letter}`);
    ids.add(`at_line_rapintro_${letter}`);
    for (const syl of (row.vc || []).concat(row.cvc || [])) {
      const id = syllableAssetId(syl);
      if (id) ids.add(id);
    }
    for (const call of row.calls || []) {
      const id = syllableAssetId(call.syl);
      if (id) ids.add(id);
    }
  }
  ids.delete("at_syl_as");
  return [...ids];
}
