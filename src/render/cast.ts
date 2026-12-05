import * as THREE from "three";
import { tryCutout } from "./puppet";

export type Who = "amy" | "ben" | "mia" | "sam" | "alien" | "zoey";
export type Pose = "idle" | "run" | "jump" | "catch" | "cheer" | "worry" | "talk" | "hide" | "dodge";

const INK = "#1b2830";

export interface Actor {
  who: Who;
  root: THREE.Group;
  setPose(pose: Pose): void;
  kick(amount: number): void;
  setBadge(label: string | null): void;
  face(x: number, z: number): void;
  update(dt: number, camera: THREE.Camera): void;
  /** True on the frame a running foot lands. Optional so older callers stay valid. */
  planted?: boolean;
}

const badgeCache = new Map<string, THREE.CanvasTexture>();

/** The spelling already chosen for this choice. Beep stays a picture. Case is kept. */
export function letterDisc(label: string): string {
  if (!label) return "?";
  if (label.toLowerCase() === "beep") return "beep";
  return label;
}

function facePx(text: string, one: number, two: number, more: number): number {
  if (text.length <= 1) return one;
  if (text.length === 2) return two;
  return more;
}

/** Load the rounded face used on every letter disc and chalk square. */
export function loadKidFont(): Promise<void> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return Promise.resolve();
  const face = new FontFace("Fredoka", `url(${import.meta.env.BASE_URL}fonts/Fredoka.ttf)`, { weight: "700" });
  return face
    .load()
    .then((loaded) => {
      (document.fonts as unknown as { add(face: FontFace): void }).add(loaded);
    })
    .catch(() => undefined);
}

/** Letter discs are game UI, not characters. The cast itself is only the approved cut-out PNGs. */
export function badgeTexture(label: string): THREE.CanvasTexture {
  const key = letterDisc(label);
  const hit = badgeCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.clearRect(0, 0, 256, 256);
  g.beginPath();
  g.arc(128, 128, 108, 0, Math.PI * 2);
  g.fillStyle = "#fffdf8";
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (key === "beep") {
    g.lineWidth = 12;
    g.lineCap = "round";
    g.beginPath();
    g.arc(128, 128, 36, -0.8, 0.8);
    g.stroke();
    g.beginPath();
    g.arc(128, 128, 62, -0.7, 0.7);
    g.stroke();
  } else {
    g.font = `700 ${facePx(key, 156, 112, 84)}px Fredoka, 'Trebuchet MS', Verdana, sans-serif`;
    g.fillText(key, 128, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeCache.set(key, tex);
  return tex;
}

export function makeBadge(label: string, size = 0.72): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: badgeTexture(label), transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.name = "badge";
  mesh.renderOrder = 80;
  return mesh;
}

/** A printed patch for a child's shirt. The puppet parks it on the chest each frame. */
export function makeShirtPatch(label: string): THREE.Mesh {
  const text = letterDisc(label);
  const key = `shirt:${text}`;
  let map = badgeCache.get(key);
  if (!map) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 280;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("canvas");
    g.clearRect(0, 0, 512, 280);
    g.beginPath();
    g.roundRect(16, 18, 480, 244, 48);
    g.fillStyle = "#fffdf8";
    g.fill();
    g.lineWidth = 18;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = INK;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `700 ${facePx(text, 196, 150, 112)}px Fredoka, 'Trebuchet MS', Verdana, sans-serif`;
    g.fillText(text, 256, 152);
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    badgeCache.set(key, map);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.64, 0.36),
    new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.name = "badge";
  mesh.renderOrder = 100;
  return mesh;
}

/** Slideshow board: both cases of the call, side by side. */
export function caseBoard(call: string): THREE.Mesh {
  const raw = (call || "?").toLowerCase();
  const titled = raw === "beep" ? "beep" : raw.charAt(0).toUpperCase() + raw.slice(1);
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 320;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.clearRect(0, 0, 768, 320);
  g.beginPath();
  g.roundRect(12, 12, 744, 296, 36);
  g.fillStyle = "#fffdf8";
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 128px Fredoka, 'Trebuchet MS', Verdana, sans-serif";
  g.fillText(titled, 210, 168);
  g.fillText(raw, 558, 168);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 1.12),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }),
  );
  mesh.name = "case-board";
  return mesh;
}

/** Approved cut-outs only. A missing rig is a load error, not a drawn stand-in. */
export function createActor(who: Who): Actor {
  const cut = tryCutout(who);
  if (!cut) throw new Error(`approved cut-out missing for ${who}`);
  return cut;
}

export const KIDS: Who[] = ["amy", "ben", "mia", "sam"];
