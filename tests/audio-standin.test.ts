import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AudioBus, standinUrl } from "../src/audio/bus";
import type { ManifestEntry, ManifestFile } from "../src/curriculum/types";

function phonics(): ManifestEntry[] {
  const index = JSON.parse(readFileSync(new URL("../data/at_manifest.json", import.meta.url), "utf8")) as ManifestFile;
  const rows: ManifestEntry[] = [];
  for (const info of Object.values(index.parts || {})) {
    const part = JSON.parse(readFileSync(new URL(`../data/${info.file}`, import.meta.url), "utf8")) as ManifestFile;
    for (const entry of part.entries || []) {
      if (entry.type === "sound" || entry.type === "syllable") rows.push(entry);
    }
  }
  return rows;
}

function installAudio(fetchImpl: (url: string) => Promise<Response>): { started: () => number; chirps: () => number; state: () => string } {
  let started = 0;
  let chirps = 0;
  const ctx = {
    state: "suspended",
    currentTime: 0,
    destination: {},
    sampleRate: 22050,
    resume() {
      this.state = "running";
      return Promise.resolve();
    },
    decodeAudioData() {
      return Promise.resolve({ duration: 0.42 });
    },
    createGain() {
      const gain = {
        value: 1,
        setValueAtTime() {},
        exponentialRampToValueAtTime() {},
      };
      return { gain, connect() {} };
    },
    createOscillator() {
      return {
        type: "sine",
        frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {
          chirps += 1;
        },
        stop() {},
      };
    },
    createBufferSource() {
      return {
        buffer: null as unknown,
        connect() {},
        start() {
          started += 1;
        },
        stop() {},
      };
    },
  };
  const g = globalThis as unknown as { window: unknown; fetch: typeof fetch };
  g.window = {
    location: { search: "?tts=0" },
    AudioContext: function AudioContext(this: unknown) {
      return ctx;
    },
    setTimeout: globalThis.setTimeout,
  };
  g.fetch = ((url: string) => fetchImpl(String(url))) as typeof fetch;
  return {
    started: () => started,
    chirps: () => chirps,
    state: () => ctx.state,
  };
}

describe("phonics stand-ins", () => {
  it("has a spoken clip for every sound and syllable, and not the banned one", () => {
    const rows = phonics();
    expect(rows.length).toBeGreaterThan(200);
    const index = JSON.parse(readFileSync(new URL("../public/audio/standin/index.json", import.meta.url), "utf8")) as Record<string, string>;
    const files = new Set(readdirSync(new URL("../public/audio/standin/", import.meta.url)).filter((name) => name.endsWith(".wav")));
    expect(index.at_sound_a).toBe("/æ/");
    expect(index.at_sound_s).toBe("/sæs/");
    expect(index.at_syl_as).toBeUndefined();
    for (const entry of rows) {
      expect(entry.id).not.toBe("at_syl_as");
      expect(index[entry.id]).toBe(entry.ipa);
      expect(files.has(`${entry.id}.wav`)).toBe(true);
      const bytes = readFileSync(new URL(`../public/audio/standin/${entry.id}.wav`, import.meta.url));
      expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
      expect(bytes.length).toBeGreaterThan(4000);
    }
    expect(standinUrl("/alien-talk/", "at_sound_a")).toBe("/alien-talk/audio/standin/at_sound_a.wav");
    expect(standinUrl("/alien-talk/", "at_line_listen")).toBeNull();
  });

  it("plays the stand-in on a running context and records the play", async () => {
    const fetches: string[] = [];
    const audio = installAudio(async (url) => {
      fetches.push(url);
      if (url.endsWith("audio/standin/at_sound_a.wav")) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      return new Response(null, { status: 404 });
    });
    const bus = new AudioBus({ note: () => null, entry: () => undefined } as never);
    await bus.play("at_sound_a");
    expect(audio.started()).toBe(1);
    expect(audio.state()).toBe("running");
    const report = bus.report();
    expect(report.state).toBe("running");
    expect(report.trace).toContainEqual({ id: "at_sound_a", via: "standin", state: "running" });
    expect(fetches.some((url) => url.endsWith("audio/standin/at_sound_a.wav"))).toBe(true);
  });

  it("plays a real at_sound_ file before the stand-in", async () => {
    const fetches: string[] = [];
    const audio = installAudio(async (url) => {
      fetches.push(url);
      if (url.includes("/assets/audio/at_sound_a.wav")) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      return new Response(null, { status: 404 });
    });
    const bus = new AudioBus({
      note: () => "/alien-talk/assets/audio/at_sound_a.wav",
      entry: () => undefined,
    } as never);
    await bus.play("at_sound_a");
    expect(audio.started()).toBe(1);
    expect(bus.report().trace[0]).toMatchObject({ id: "at_sound_a", via: "file", state: "running" });
    expect(fetches).toEqual(["/alien-talk/assets/audio/at_sound_a.wav"]);
  });

  it("plays only the approved bark and whine beside the call (yip is silent)", async () => {
    const fetches: string[] = [];
    const audio = installAudio(async (url) => {
      fetches.push(url);
      if (url.endsWith("audio/standin/at_sound_a.wav") || url.includes("audio/sfx/zoey-")) {
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });
    const bus = new AudioBus({ note: () => null, entry: () => undefined } as never);
    const playing = bus.play("at_sound_a");
    bus.aside("happy");
    bus.aside("whine");
    bus.aside("yip");
    await playing;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(audio.state()).toBe("running");
    expect(audio.chirps()).toBe(0);
    expect(audio.started()).toBe(3);
    expect(fetches.some((url) => url.endsWith("audio/sfx/zoey-bark.wav"))).toBe(true);
    expect(fetches.some((url) => url.endsWith("audio/sfx/zoey-whine.wav"))).toBe(true);
    expect(bus.report().trace).toContainEqual({ id: "zoey-bark", via: "file", state: "running" });
    expect(bus.report().trace).toContainEqual({ id: "zoey-whine", via: "file", state: "running" });
    expect(bus.report().trace).toContainEqual({ id: "at_sound_a", via: "standin", state: "running" });
  });

  it("plays Zoey's dog file when the book has it", async () => {
    const fetches: string[] = [];
    const audio = installAudio(async (url) => {
      fetches.push(url);
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    });
    const bus = new AudioBus({
      note: (id: string) => `/alien-talk/assets/audio/${id}.mp3`,
      entry: () => undefined,
    } as never);
    bus.aside("happy");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(audio.started()).toBe(1);
    expect(fetches).toEqual(["/alien-talk/assets/audio/at_line_zoey_bark_happy.mp3"]);
  });
});
