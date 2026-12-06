import * as THREE from "three";
import { reportBody } from "../game/feel";
import { footfall } from "./companion";
import type { Actor, Pose, Who } from "./cast";

/**
 * Whole-frame sprites from data/at_views_v2_manifest.json.
 * Pose names and anim frame lists come from the manifest, so a later
 * run/walk pass on art/views-v2 is picked up without new frame indexes.
 * There are no limb rigs.
 */

const SCALE = 0.01;

export type ViewName = "front" | "front34" | "side" | "back34" | "back";

/** Screen-space move: +along is away from the camera, +across is screen-right. */
export function viewName(along: number, across: number): ViewName {
  const span = Math.hypot(along, across) || 1;
  const az = along / span;
  const ax = Math.abs(across / span);
  if (az > 0.82 && ax < 0.4) return "back";
  if (az < -0.82 && ax < 0.4) return "front";
  if (az > 0.35) return "back34";
  if (az < -0.35) return "front34";
  return "side";
}

/** Idle at rest, walk at a stroll, run when the ground speed is a real run. */
export function gait(speed: number): "idle" | "walk" | "run" {
  if (speed < 0.45) return "idle";
  if (speed < 2.5) return "walk";
  return "run";
}

interface FrameDef {
  pose: string;
  file: string;
  size_px: [number, number];
  origin: [number, number];
  lift_px: number;
  facing?: string;
  /** Sheet cell [column, row]. Sheets in schema 2 are 8 columns wide. */
  cell?: [number, number];
  hand?: { u: number; v: number };
}

interface AnimDef {
  frames: string[];
  fps: number;
  loop?: boolean;
  yoyo?: boolean;
}

interface CharacterDef {
  px_per_unit?: number;
  columns?: number;
  frames: FrameDef[];
  anims: Record<string, AnimDef>;
  variants?: {
    plain_shirt?: { frames: { pose: string; file: string }[] };
  };
}

interface LoadedFrame extends FrameDef {
  texture: THREE.Texture;
  worldW: number;
  worldH: number;
  /** Lowest opaque row, 0 at the top and 1 at the bottom, so that paw sits on y=0. */
  sole: number;
}

interface LoadedCharacter {
  px: number;
  /** Standing height in world units. Every full-body frame uses it, so nothing pops scale. */
  stature: number;
  frames: Map<string, LoadedFrame>;
  anims: Record<string, AnimDef>;
}

const cast = new Map<Who, LoadedCharacter>();
let loading: Promise<void> | null = null;

const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const chest = new THREE.Vector3();
const raycaster = new THREE.Raycaster();

/** Fraction down the image of the lowest painted pixel. Feet and paws use this, not the cell edge. */
function measureSole(img: HTMLImageElement): number {
  const w = img.width;
  const h = img.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g || w < 2 || h < 2) return 1;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h).data;
  const step = w > 240 ? 2 : 1;
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x += step) {
      if (data[(y * w + x) * 4 + 3] > 16) return (y + 1) / h;
    }
  }
  return 1;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(url));
    img.src = url;
  });
}

/**
 * The release frame paints the ball just off the forward hand.
 * The centroid of that saturated blob is where the flying ball starts.
 * Earlier throw frames paint the ball in the cocked hand, so they need no anchor.
 */
function measureReleaseBall(img: HTMLImageElement): { u: number; v: number } | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return undefined;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, img.width, img.height).data;
  let sx = 0;
  let sy = 0;
  let n = 0;
  const step = Math.max(1, Math.floor(img.width / 90));
  for (let y = 0; y < img.height * 0.42; y += step) {
    for (let x = img.width * 0.6; x < img.width; x += step) {
      const i = (Math.floor(y) * img.width + Math.floor(x)) * 4;
      if (data[i + 3] < 48) continue;
      const r = data[i];
      const gv = data[i + 1];
      const b = data[i + 2];
      const mx = Math.max(r, gv, b);
      const mn = Math.min(r, gv, b);
      if (mx < 80 || (mx - mn) / mx < 0.45) continue;
      sx += x;
      sy += y;
      n += 1;
    }
  }
  if (n < 8) return undefined;
  return { u: sx / n / img.width, v: sy / n / img.height };
}

export function prepareViews(): Promise<void> {
  if (!loading) loading = loadAll();
  return loading;
}

async function loadAll(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const res = await fetch(`${base}data/at_views_v2_manifest.json`);
  if (!res.ok) throw new Error("views v2 manifest missing");
  const manifest = (await res.json()) as {
    schema?: string;
    px_per_unit?: number;
    repo_base?: string;
    characters: Record<string, CharacterDef>;
  };
  if (manifest.schema !== "at_views_v2/2") throw new Error(`views manifest schema ${manifest.schema}`);
  const root = `${base}${manifest.repo_base || "assets/img/views_v2/"}`;
  const pxDefault = manifest.px_per_unit || 2.5;
  await Promise.all(
    (Object.keys(manifest.characters) as Who[]).map(async (who) => {
      const spec = manifest.characters[who];
      if (spec.columns !== 8) throw new Error(`${who} sheet is ${spec.columns} columns`);
      const px = spec.px_per_unit || pxDefault;
      // The game prints the shirt letter. Mia and Ben's plain sheets have no star or stripe.
      const plain = new Map((spec.variants?.plain_shirt?.frames || []).map((frame) => [frame.pose, frame.file]));
      const frames = new Map<string, LoadedFrame>();
      await Promise.all(
        spec.frames.map(async (frame) => {
          const file = plain.get(frame.pose) || frame.file;
          const img = await loadImage(`${root}${file}`);
          const texture = new THREE.Texture(img);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.magFilter = THREE.LinearFilter;
          texture.minFilter = THREE.LinearFilter;
          texture.generateMipmaps = false;
          texture.needsUpdate = true;
          const [w, h] = frame.size_px;
          frames.set(frame.pose, {
            ...frame,
            file,
            texture,
            worldW: (w / px) * SCALE,
            worldH: (h / px) * SCALE,
            sole: measureSole(img),
            hand: frame.pose === "throw_release" ? measureReleaseBall(img) : undefined,
          });
        }),
      );
      // One standing height for every full-body frame. A run cell is a different crop,
      // not a different kid, so the world size stays the one from the stand.
      const refPose = (who === "zoey" ? ["side", "front", "stand34"] : ["idle", "front", "side"]).find((name) => frames.has(name));
      const ref = (refPose && frames.get(refPose)) || frames.values().next().value;
      const stature = ref?.worldH || 1;
      for (const frame of frames.values()) {
        if (frame.pose === "crouch_hide" || frame.pose === "sit") continue;
        // A gallop is wider than it is tall. Stretching it up to standing height
        // turns the dog into a different size. Throw frames are full of the pose,
        // including a wide one, and still share the standing height.
        const gallop = who === "zoey" && frame.worldW > frame.worldH;
        if (gallop) continue;
        if (frame.worldW > frame.worldH && !frame.pose.startsWith("throw_")) continue;
        const aspect = frame.worldW / Math.max(frame.worldH, 1e-4);
        frame.worldH = stature;
        frame.worldW = stature * aspect;
      }
      cast.set(who, { px, stature, frames, anims: spec.anims });
    }),
  );
}

function framesOf(who: Who): LoadedCharacter {
  const found = cast.get(who);
  if (!found) throw new Error(`views v2 not loaded for ${who}`);
  return found;
}

function findFrame(ch: LoadedCharacter, name: string): LoadedFrame {
  const found =
    ch.frames.get(name) ||
    ch.frames.get("idle") ||
    ch.frames.get("stand34") ||
    ch.frames.get("front") ||
    ch.frames.values().next().value;
  if (!found) throw new Error(`views v2 frame missing: ${name}`);
  return found;
}

/** Anim frames from the manifest. A view-specific cycle wins when a later art pass adds one. */
function cycle(ch: LoadedCharacter, kind: "walk" | "run", view: ViewName): string[] {
  const named = ch.anims[`${kind}_${view}`] || ch.anims[kind];
  const list = (named?.frames || []).filter((pose) => ch.frames.has(pose));
  if (list.length) return list;
  const side = ch.anims[kind];
  return (side?.frames || []).filter((pose) => ch.frames.has(pose));
}

function animFps(ch: LoadedCharacter, key: string, fallback: number): number {
  return ch.anims[key]?.fps || fallback;
}

/**
 * Throw sheets are ready, windup, stride, release, follow.
 * Hold the bent-elbow wind-up and the follow-through. The straight release is brief.
 */
function throwFrameIndex(phase: number, count: number): number {
  if (count <= 1) return 0;
  const p = Math.max(0, Math.min(0.999, phase));
  const cuts = [0.08, 0.46, 0.62, 0.74];
  let index = 0;
  for (const cut of cuts) if (p >= cut) index += 1;
  return Math.min(count - 1, index);
}

export function createSprite(who: Who, shirtPatch: (label: string) => THREE.Mesh): Actor {
  const ch = framesOf(who);
  const root = new THREE.Group();
  root.name = who;
  const body = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.45,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
    }),
  );
  body.userData.sprite = true;
  body.renderOrder = 2;
  const handAnchor = new THREE.Object3D();
  handAnchor.position.z = 0.04;
  body.add(handAnchor);
  const handWorld = new THREE.Vector3();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({
      color: 0x0a1016,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  shadow.renderOrder = 3;
  shadow.userData.sprite = true;
  root.add(shadow, body);

  let pose: Pose = "idle";
  let throwPhase = 0;
  let lookX = 0;
  let lookZ = 0;
  let lookSet = false;
  let badge: THREE.Mesh | null = null;
  let badgeOn = false;
  let prevX = 0;
  let prevZ = 0;
  let havePrev = false;
  let age = 0;
  let clock = 0;
  let shown = "";
  let lastFlip = false;
  let lastView: ViewName = "front";
  let lastAcross = 1;
  let maxStep = 0;
  const actor: Actor = {
    who,
    root,
    anim: "idle",
    speed: 0,
    footY: 0,
    jumping: false,
    hiding: false,
    occluded: false,
    step: 0,
    planted: false,
    setPose(next) {
      pose = next;
    },
    setThrow(phase) {
      pose = "throw";
      throwPhase = Math.max(0, Math.min(1, phase));
    },
    kick() {
      /* The frame art carries the squash. A rig kick would detach nothing, but it would bob the feet. */
    },
    setBadge(label) {
      badge?.removeFromParent();
      badge = null;
      badgeOn = !!label;
      if (!label) return;
      badge = shirtPatch(label);
      badge.userData.sprite = true;
      body.add(badge);
    },
    face(x, z) {
      lookX = x;
      lookZ = z;
      lookSet = true;
    },
    hand(out) {
      return out.copy(handWorld);
    },
    update(dt, camera) {
      if (who === "zoey") root.position.y = 0;
      age += dt;
      const dx = root.position.x - prevX;
      const dz = root.position.z - prevZ;
      const moved = havePrev ? Math.hypot(dx, dz) : 0;
      const speed = dt > 1e-4 ? moved / dt : 0;
      if (havePrev && age > 0.45) maxStep = Math.max(maxStep, moved);
      prevX = root.position.x;
      prevZ = root.position.z;
      havePrev = true;

      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 1e-8) forward.set(0, 0, -1);
      else forward.normalize();
      right.set(-forward.z, 0, forward.x);
      const along = dx * forward.x + dz * forward.z;
      const across = dx * right.x + dz * right.z;
      if (Math.abs(across) > 0.002) lastAcross = across;
      const view = viewName(along, across);
      if (speed > 0.45) lastView = view;
      const legs = gait(speed);

      let action: Pose | "walk" = pose;
      const hold = pose === "throw" || pose === "jump" || pose === "catch";
      if (!hold && speed >= 0.8 && (pose === "cheer" || pose === "talk" || pose === "worry" || pose === "dodge" || pose === "hide")) {
        action = "run";
      } else if (pose === "run" || pose === "idle") action = legs === "idle" ? "idle" : "run";

      let names: string[] = [];
      let fps = 8;
      let loop = true;
      let yoyo = false;
      let single: string | null = null;
      let throwSeq: string[] | null = null;
      if (who === "zoey" && action === "cheer") single = "bark";
      else if (who === "zoey" && action === "worry") single = "whine";
      else if (who === "zoey" && action === "talk") single = "sniff";
      else if (who === "zoey" && action === "hide") single = "sit";
      else if (action === "jump") single = ch.frames.has("hop_two") ? "hop_two" : "idle";
      else if (action === "throw") {
        throwSeq = (ch.anims.throw?.frames || []).filter((name) => ch.frames.has(name));
        names = throwSeq;
        fps = ch.anims.throw?.fps || 8;
        loop = false;
      } else if (action === "worry") single = "sad";
      else if (action === "talk") single = ch.anims.wave ? "wave" : "idle";
      else if (action === "hide") single = "crouch_hide";
      else if (action === "catch" || action === "dodge" || action === "cheer") single = action;
      else if (legs === "idle" || action === "idle") {
        if (!actor.hiding && (lastView === "back" || lastView === "back34") && ch.frames.has("back34")) {
          names = ["back34"];
          fps = 1;
          loop = false;
        } else {
          const idle = ch.anims.idle;
          names = (idle?.frames || ["idle"]).filter((name) => ch.frames.has(name));
          fps = idle?.fps || 1.5;
          yoyo = !!idle?.yoyo;
          loop = idle?.loop !== false;
        }
      } else {
        const kind = who === "zoey" || legs === "walk" ? "walk" : "run";
        names = cycle(ch, kind, view);
        const spec = ch.anims[`${kind}_${view}`] || ch.anims[kind];
        fps = spec?.fps || (kind === "run" ? 12 : 8);
        const ref = kind === "run" ? 4.8 : 1.8;
        fps *= Math.max(0.7, Math.min(1.65, speed / ref));
        loop = true;
      }
      if (single) {
        names = [single];
        fps = animFps(ch, single, 1);
        loop = false;
      }
      if (!names.length) names = ["idle"];

      clock += dt;
      let index = 0;
      if (throwSeq && throwSeq.length) {
        index = throwFrameIndex(throwPhase, throwSeq.length);
      } else if (names.length > 1 && loop) {
        const span = yoyo ? names.length * 2 - 2 : names.length;
        const tick = Math.floor(clock * fps) % Math.max(1, span);
        index = yoyo && tick >= names.length ? span - tick : tick % names.length;
      }
      const frame = findFrame(ch, names[index] || names[0]);
      if (frame.pose !== shown) {
        shown = frame.pose;
        const mat = body.material as THREE.MeshBasicMaterial;
        mat.map = frame.texture;
        mat.needsUpdate = true;
        if ((frame.pose === "walk_1" || frame.pose === "run_1") && speed > 0.45) {
          const at = new THREE.Vector3();
          root.getWorldPosition(at);
          footfall(at.x, at.z);
          actor.planted = true;
        } else actor.planted = false;
      } else actor.planted = false;

      let flip = lastFlip;
      if (action === "throw" && lookSet) {
        const tx = lookX - root.position.x;
        const tz = lookZ - root.position.z;
        const side = tx * right.x + tz * right.z;
        flip = side < 0;
      } else if (speed > 0.35) flip = across < 0;
      else if (Math.abs(lastAcross) > 0) flip = lastAcross < 0;
      const turned = frame.facing === "right" || frame.facing === "screen-right";
      if (!turned && (frame.facing === "front" || action === "idle" || action === "jump" || action === "cheer")) flip = false;
      lastFlip = flip;

      const cx = (0.5 - frame.origin[0]) * frame.worldW;
      // The lowest painted paw sits on the root. A small sink keeps the paw in the ground
      // plane so a side-on walk does not read as floating. A jump keeps the painted pose.
      const sink = action === "jump" ? 0 : 0.035;
      body.position.set(flip ? -cx : cx, (frame.sole - 0.5) * frame.worldH - sink, 0);
      body.scale.set(flip ? -frame.worldW : frame.worldW, frame.worldH, 1);
      const dxCam = camera.position.x - root.position.x;
      const dzCam = camera.position.z - root.position.z;
      body.rotation.y = Math.atan2(dxCam, dzCam);

      if (badge) {
        badge.position.set(0, 0.12, 0.02);
        const sx = 0.46 / frame.worldW;
        const sy = 0.22 / frame.worldH;
        badge.scale.set(flip ? -sx : sx, sy, 1);
        badge.visible = badgeOn && frame.facing !== "right" && frame.facing !== "back";
      }
      if (frame.hand) {
        handAnchor.position.set(frame.hand.u - 0.5, 0.5 - frame.hand.v, 0.08);
      }
      handAnchor.getWorldPosition(handWorld);

      // Everyone is painted on the first frame. A fade-in reads as popping into the scene.
      const fade = 1;
      const distCam = Math.hypot(dxCam, dzCam) || 1;
      const mat = body.material as THREE.MeshBasicMaterial;
      mat.opacity = fade;
      mat.depthWrite = !actor.hiding;
      // A hider is pushed back in depth so the bush, tree or ship wins the silhouette.
      mat.polygonOffset = actor.hiding;
      mat.polygonOffsetFactor = actor.hiding ? 3 : 0;
      mat.polygonOffsetUnits = actor.hiding ? 3 : 0;
      body.renderOrder = actor.hiding ? 0 : 2;
      // One contact shadow for every character, in every game. It sits just above the
      // ground and in front of the paws so it still reads on asphalt and grass.
      const nudge = who === "zoey" ? ch.stature * 0.22 : ch.stature * 0.14;
      shadow.position.set((dxCam / distCam) * nudge, 0.045 - root.position.y, (dzCam / distCam) * nudge);
      const wide = who === "zoey" ? ch.stature * 1.15 : ch.stature * 0.55;
      const deep = who === "zoey" ? ch.stature * 0.62 : ch.stature * 0.36;
      shadow.scale.set(wide, deep, 1);
      (shadow.material as THREE.MeshBasicMaterial).opacity = 0.82;
      if (who === "zoey") root.position.y = 0;

      // lift_px is the run and jump art. The ground anchor is the root.
      const footY = root.position.y;
      const jumping = action === "jump";
      let occluded = false;
      const cover = root.userData.cover as { x?: number; z?: number } | undefined;
      if (actor.hiding && cover && typeof cover.x === "number" && typeof cover.z === "number") {
        // Far side of the cover: further from the camera than the prop, so the prop draws in front.
        const coverD = Math.hypot(cover.x - camera.position.x, cover.z - camera.position.z);
        const selfD = Math.hypot(root.position.x - camera.position.x, root.position.z - camera.position.z);
        occluded = selfD > coverD + 0.15;
      } else if (actor.hiding && root.parent) {
        root.getWorldPosition(chest);
        chest.y += 0.55;
        const origin = camera.position;
        const dir = chest.clone().sub(origin);
        const dist = dir.length();
        if (dist > 0.3) {
          dir.multiplyScalar(1 / dist);
          raycaster.set(origin, dir);
          raycaster.far = dist - 0.18;
          const hits = raycaster.intersectObjects(root.parent.children, true);
          occluded = hits.some((hit) => hit.object.visible && !hit.object.userData.sprite);
        }
      }

      let anim = legs === "idle" ? "idle" : legs;
      if (action === "jump") anim = "jump";
      else if (action === "throw") anim = frame.pose;
      else if (action === "hide" && speed < 0.8) anim = "hide";
      else if (action === "catch") anim = "catch";
      else if (single === "bark" || single === "whine" || single === "sniff" || single === "sit") anim = single;
      else if (action === "cheer" && speed < 0.8) anim = "cheer";
      else if (action === "talk" && speed < 0.8) anim = who === "zoey" ? "sniff" : "wave";
      else if (action === "worry" && speed < 0.8) anim = who === "zoey" ? "whine" : "sad";
      else if (action === "dodge" && speed < 0.8) anim = "dodge";

      actor.anim = anim;
      actor.speed = speed;
      actor.footY = footY;
      actor.jumping = jumping;
      actor.occluded = occluded;
      actor.step = maxStep;
      const radius = who === "zoey" ? 0.4 : who === "alien" ? 0.46 : 0.38;
      reportBody({
        x: root.position.x,
        z: root.position.z,
        r: radius,
        anim,
        speed,
        footY,
        jumping,
        hiding: actor.hiding,
        occluded,
        step: maxStep,
      });
    },
  };
  return actor;
}
