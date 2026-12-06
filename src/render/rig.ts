import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { reportBody } from "../game/feel";
import type { Actor, Pose, Who } from "./cast";

/** Who is loaded. Kids and Zoey keep the file's own height. */
const TARGET: Record<Who, number> = {
  amy: 1.2,
  ben: 1.2,
  mia: 1.2,
  sam: 1.2,
  alien: 1.4,
  zoey: 0.5,
};

/**
 * The alien file stands at 1.42 m, which reads as an adult next to Ben (1.25) and Sam (1.22).
 * Fitted to 1.27 m so he is the same age as the kids, about 7 or 8, in every scene.
 * The file's own proportions still read as a teen (small head, long limbs), so the bones
 * below reshape him to a child before that height is applied.
 */
export const ALIEN_STATURE = 1.27;

/**
 * Child shape applied to the alien skeleton only. The head bone lands at 1.3 in world
 * space, the top of the 1.2–1.3 range, because 1.25 still read small next to the kids'
 * hair. Legs and arms shorten along their rest joints until they match Ben's fraction
 * of height. The chest and hips grow in width, and the neck, spine and limbs cancel
 * that scale so only the torso thickens. The neck is also shorter, so the head sits
 * down on the shoulders the way the kids' heads do.
 */
const ALIEN_CHILD = { head: 1.3, chest: 1.18, leg: 0.66, arm: 0.84, neck: 0.74, neckWide: 1.12, hips: 1.08 };

function applyChildShape(scene: THREE.Object3D): void {
  const bone = (name: string) => scene.getObjectByName(name);
  const { head, chest: wide, leg, arm, neck: neckLen, neckWide, hips } = ALIEN_CHILD;
  const hip = bone("hips");
  const spine = bone("spine");
  if (hip) hip.scale.set(hips, 1, hips);
  if (spine) spine.scale.set(1 / hips, 1, 1 / hips);
  const chest = bone("chest");
  const neck = bone("neck");
  if (chest) chest.scale.set(wide, 1, wide);
  if (neck) {
    neck.scale.set(neckWide / wide, 1, neckWide / wide);
    neck.position.y *= neckLen;
  }
  for (const side of ["L", "R"]) {
    const upper = bone(`upperArm_${side}`);
    if (upper) upper.scale.set(1 / wide, 1, 1 / wide);
    const thigh = bone(`thigh_${side}`);
    if (thigh) thigh.scale.set(1 / hips, 1, 1 / hips);
    bone(`forearm_${side}`)?.position.multiplyScalar(arm);
    bone(`hand_${side}`)?.position.multiplyScalar(arm);
    const shin = bone(`shin_${side}`);
    const foot = bone(`foot_${side}`);
    if (shin) shin.position.y *= leg;
    if (foot) foot.position.y *= leg;
  }
  bone("head")?.scale.set(head / neckWide, head, head / neckWide);
}

function headShareOf(scene: THREE.Object3D, box: THREE.Box3): number {
  const neck = scene.getObjectByName("neck");
  const span = Math.max(0.2, box.max.y - box.min.y);
  if (!neck) return 0;
  const neckY = neck.getWorldPosition(new THREE.Vector3()).y;
  return (box.max.y - neckY) / span;
}

/**
 * A requested clip plays when the file has it. Otherwise the closest pose.
 * Zoey's sit is intentionally not in this chain: that clip is too rough to show.
 */
const CHAIN: Record<string, string[]> = {
  idle: ["idle"],
  walk: ["walk", "run", "idle"],
  run: ["run", "walk", "idle"],
  jump: ["jump", "hop", "idle"],
  hop: ["hop", "jump", "idle"],
  throw: ["throw", "idle"],
  hide: ["hide", "peek", "idle"],
  peek: ["peek", "hide", "idle"],
  cheer: ["cheer", "wave", "clap", "idle"],
  wave: ["wave", "cheer", "idle"],
  catch: ["catch", "cheer", "idle"],
  dodge: ["dodge", "run", "walk"],
  worry: ["worry", "idle"],
  talk: ["wave", "talk", "cheer", "idle"],
  sit: ["idle"],
  bark: ["bark", "cheer", "idle"],
  dig: ["dig", "bark", "idle"],
  hands_up: ["hands_up", "wave", "cheer", "idle"],
  touch_head: ["touch_head", "wave", "idle"],
  clap: ["clap", "cheer", "wave", "idle"],
};

export function resolveClip(have: ReadonlySet<string>, want: string): string {
  const chain = CHAIN[want] || [want, "idle"];
  return chain.find((name) => have.has(name)) || (have.has("idle") ? "idle" : [...have][0] || "idle");
}

interface Fit {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  names: Set<string>;
  scale: number;
  drop: number;
  restFoot: number;
  height: number;
  /** Neck-to-crown divided by stature. The same measure on every humanoid. */
  headShare: number;
  /** Metres the in-place cycle travels, so playback can match the root. */
  walkStride: number;
  runStride: number;
  chestY: number;
  chestZ: number;
}

const fits = new Map<Who, Fit>();
let ready = false;

function bodyBox(scene: THREE.Object3D, who: Who): THREE.Box3 {
  const box = new THREE.Box3();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (who === "alien" && /antenna|bulb/i.test(mesh.name)) return;
    if (who === "zoey" && /legTuft/i.test(mesh.name)) return;
    box.expandByObject(mesh);
  });
  if (box.isEmpty()) box.setFromObject(scene);
  return box;
}

/** How far one foot swings along +Z in a cycle. That is the distance the root should cover. */
function gaitStride(scene: THREE.Group, clip: THREE.AnimationClip | undefined, foot: string): number {
  if (!clip) return 0.45;
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip);
  action.play();
  const point = new THREE.Vector3();
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  const steps = 18;
  const dt = clip.duration / steps;
  for (let i = 0; i <= steps; i++) {
    mixer.update(i === 0 ? 0 : dt);
    scene.updateMatrixWorld(true);
    const bone = scene.getObjectByName(foot);
    if (!bone) continue;
    bone.getWorldPosition(point);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  const span = maxZ - minZ;
  return span > 0.08 ? span : 0.45;
}

/** Jump and hop lift the game root. Leave that height out of the clip so it is not added twice. */
function groundedClip(clip: THREE.AnimationClip): THREE.AnimationClip {
  if (clip.name !== "jump" && clip.name !== "hop") return clip;
  const tracks = clip.tracks.filter((track) => track.name !== "root.position");
  return tracks.length === clip.tracks.length ? clip : new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

function fitOf(who: Who, scene: THREE.Group, clips: THREE.AnimationClip[]): Fit {
  if (who === "alien") applyChildShape(scene);
  const foot = who === "zoey" ? "fP_L" : "foot_L";
  const walkStride = gaitStride(scene, clips.find((clip) => clip.name === "walk"), foot);
  const runStride = gaitStride(scene, clips.find((clip) => clip.name === "run"), foot);
  const mixer = new THREE.AnimationMixer(scene);
  const idle = clips.find((clip) => clip.name === "idle");
  if (idle) mixer.clipAction(idle).play();
  mixer.update(0.05);
  scene.updateMatrixWorld(true);
  const box = bodyBox(scene, who);
  const span = Math.max(0.2, box.max.y - box.min.y);
  const height = who === "alien" ? span : Math.max(0.2, box.max.y - Math.min(0, box.min.y));
  const headShare = headShareOf(scene, box);
  const feet = who === "zoey" ? ["fP_L", "fP_R", "hP_L", "hP_R"] : ["foot_L", "foot_R"];
  let restFoot = Number.POSITIVE_INFINITY;
  for (const name of feet) {
    const bone = scene.getObjectByName(name);
    if (!bone) continue;
    restFoot = Math.min(restFoot, bone.getWorldPosition(new THREE.Vector3()).y);
  }
  if (!Number.isFinite(restFoot)) restFoot = 0.02;
  const chest = scene.getObjectByName("chest");
  const chestPos = new THREE.Vector3();
  chest?.getWorldPosition(chestPos);
  mixer.stopAllAction();
  scene.scale.setScalar(1);
  scene.position.set(0, 0, 0);
  const names = new Set(clips.map((clip) => clip.name));
  const map = new Map(clips.map((clip) => [clip.name, groundedClip(clip)]));
  // Kids and Zoey stay at the file size. Only the alien is fitted, and to the same stature everywhere.
  const scale = who === "alien" ? ALIEN_STATURE / height : 1;
  const drop = who === "alien" ? -box.min.y * scale : 0;
  return {
    scene,
    clips: map,
    names,
    scale,
    drop,
    restFoot: Math.max(0, restFoot * scale + drop),
    height: height * scale,
    headShare,
    walkStride: walkStride * scale,
    runStride: runStride * scale,
    chestY: chestPos.y || height * 0.55,
    chestZ: chestPos.z,
  };
}

/** Fetch the vendored manifest, preferring a v2 file when one was copied in. */
export async function loadRigs(): Promise<void> {
  if (ready) return;
  const base = import.meta.env.BASE_URL;
  const res = await fetch(`${base}assets/3d/manifest.json`);
  if (!res.ok) throw new Error("character manifest missing");
  const manifest = (await res.json()) as { characters: Record<string, { file: string }> };
  const loader = new GLTFLoader();
  await Promise.all(
    (Object.keys(TARGET) as Who[]).map(async (who) => {
      const file = manifest.characters[who]?.file || `${who}.glb`;
      const gltf = await loader.loadAsync(`${base}assets/3d/${file}`);
      fits.set(who, fitOf(who, gltf.scene, gltf.animations));
    }),
  );
  ready = true;
}

const _forward = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _ray = new THREE.Raycaster();

function bonePos(root: THREE.Object3D, name: string, out: THREE.Vector3): boolean {
  const bone = root.getObjectByName(name);
  if (!bone) return false;
  bone.getWorldPosition(out);
  return true;
}

/** How far the knee sits in front of the thigh-foot line. Negative is a backward bend. */
function kneeForward(model: THREE.Object3D, root: THREE.Group, pairs: [string, string, string][]): number {
  _forward.set(0, 0, 1).applyQuaternion(root.getWorldQuaternion(_quat));
  _forward.y = 0;
  if (_forward.lengthSq() < 1e-6) return 0;
  _forward.normalize();
  let worst = 0;
  let any = false;
  for (const [hip, knee, foot] of pairs) {
    if (!bonePos(model, hip, _a) || !bonePos(model, knee, _b) || !bonePos(model, foot, _c)) continue;
    const line = _c.sub(_a);
    const len2 = line.lengthSq() || 1;
    const along = _b.clone().sub(_a).dot(line) / len2;
    const closest = _a.clone().add(line.multiplyScalar(Math.min(1, Math.max(0, along))));
    const bend = _b.sub(closest);
    bend.y = 0;
    const sign = bend.dot(_forward);
    worst = any ? Math.min(worst, sign) : sign;
    any = true;
  }
  return worst;
}

const floatCache = new Map<string, THREE.CanvasTexture>();

/** A big letter glyph with a white outline and no backing card, billboarded above a kid. */
function floatingLetter(label: string): THREE.Sprite {
  const text = String(label || "?");
  let map = floatCache.get(text);
  if (!map) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const g = canvas.getContext("2d");
    if (g) {
      let size = text.length > 2 ? 150 : 210;
      g.font = `700 ${size}px Fredoka, 'Trebuchet MS', Verdana, sans-serif`;
      const w = g.measureText(text).width;
      if (w > 470) {
        size = Math.floor(size * (470 / w));
        g.font = `700 ${size}px Fredoka, 'Trebuchet MS', Verdana, sans-serif`;
      }
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineJoin = "round";
      g.lineWidth = 26;
      g.strokeStyle = "#ffffff";
      g.strokeText(text, 256, 136);
      g.fillStyle = "#e63946";
      g.fillText(text, 256, 136);
    }
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    floatCache.set(text, map);
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false }));
  sprite.scale.set(1.3, 0.65, 1);
  sprite.renderOrder = 90;
  // Never a raycast target (occlusion and picking rays have no camera set for sprites).
  sprite.raycast = () => {};
  sprite.name = "badge";
  return sprite;
}

export function createRig(who: Who, makePatch: (label: string) => THREE.Mesh): Actor {
  const tags = new Map<THREE.Object3D, THREE.Object3D>();
  const found = fits.get(who);
  if (!found) throw new Error(`3D rig for ${who} is not loaded`);
  const fit: Fit = found;
  const root = new THREE.Group();
  root.name = who;
  const model = cloneSkinned(fit.scene) as THREE.Group;
  model.scale.setScalar(fit.scale);
  model.position.y = fit.drop;
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (who === "zoey" && /collar/i.test(mesh.name)) mesh.visible = false;
  });
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;
  let pose: Pose = "idle";
  let throwing = false;
  let badge: THREE.Mesh | null = null;
  let age = 0;
  let havePrev = false;
  let prevX = 0;
  let prevZ = 0;
  let maxStep = 0;
  let frameStep = 0;
  let lastSpeed = 0;
  let knee = 0;
  let crouch = 0;
  let stoodUp = false;
  let aimed = false;
  const handWorld = new THREE.Vector3(0, 1, 0);
  const footNames = who === "zoey" ? ["fP_L", "fP_R", "hP_L", "hP_R"] : ["foot_L", "foot_R"];
  const knees: [string, string, string][] =
    who === "zoey"
      ? [
          ["hU_L", "hL_L", "hP_L"],
          ["hU_R", "hL_R", "hP_R"],
        ]
      : [
          ["thigh_L", "shin_L", "foot_L"],
          ["thigh_R", "shin_R", "foot_R"],
        ];

  function actionFor(name: string): THREE.AnimationAction {
    const hit = actions.get(name);
    if (hit) return hit;
    const clip = fit.clips.get(name);
    if (!clip) throw new Error(`${who} has no clip ${name}`);
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = false;
    actions.set(name, action);
    return action;
  }

  function fadeTo(name: string): THREE.AnimationAction {
    const action = actionFor(name);
    if (current === action) return action;
    action.enabled = true;
    action.paused = false;
    action.reset().fadeIn(0.18).play();
    if (current) {
      current.paused = false;
      current.fadeOut(0.18);
    }
    current = action;
    return action;
  }

  function clipFor(next: Pose): string {
    if (who === "zoey" && (next === "cheer" || next === "bark")) return resolveClip(fit.names, "bark");
    // Sit is in the file and it is rough. Idle stands in for it.
    if (who === "zoey" && (next === "idle" || next === "sit" || next === "worry" || next === "talk")) return "idle";
    if (next === "run") return resolveClip(fit.names, lastSpeed < 2.6 ? "walk" : "run");
    if (next === "talk") return resolveClip(fit.names, "wave");
    if (next === "sit") return "idle";
    return resolveClip(fit.names, next);
  }

  function matchGait(speed: number): void {
    const gait = speed < 2.6 ? "walk" : "run";
    const clip = resolveClip(fit.names, gait);
    if (!current || current.getClip().name !== clip) fadeTo(clip);
    actor.anim = clip;
    if (!current) return;
    const stride = gait === "run" ? fit.runStride : fit.walkStride;
    const authored = stride / Math.max(0.2, current.getClip().duration);
    current.timeScale = Math.min(5, Math.max(0.75, speed / Math.max(0.2, authored)));
  }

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
      const changed = next !== pose;
      pose = next;
      if (changed) {
        crouch = 0;
        stoodUp = false;
      }
      throwing = false;
      actor.jumping = next === "jump" || next === "hop";
      if ((next === "hide" || next === "peek") && stoodUp) {
        actor.anim = "idle";
        return;
      }
      const clip = clipFor(next);
      fadeTo(clip);
      actor.anim = clip;
    },
    setThrow(phase) {
      pose = "throw";
      throwing = true;
      const clip = resolveClip(fit.names, "throw");
      const action = fadeTo(clip);
      action.paused = true;
      const dur = Math.max(0.2, action.getClip().duration);
      action.time = Math.min(dur - 1 / 60, Math.max(0, phase) * dur);
      actor.anim = phase >= 0.62 ? "throw_follow" : "throw_release";
      actor.jumping = false;
    },
    kick() {
      /* The landing is the clip. A scale punch used to squash the sprite. */
    },
    setBadge(label) {
      if (badge) {
        tags.get(badge)?.removeFromParent();
        tags.delete(badge);
      }
      badge?.removeFromParent();
      badge = null;
      if (!label) return;
      badge = makePatch(label);
      // Models face +Z. The letter sits on the chest, in front of the suit.
      badge.position.set(0, fit.chestY, fit.chestZ + (who === "zoey" ? 0.16 : 0.14));
      badge.rotation.set(0, 0, 0);
      badge.scale.setScalar(who === "zoey" ? 0.45 : 0.62);
      model.add(badge);
      // Jay 2026-12-06: the letter must read from anywhere. A big floating letter (no card) above the head.
      if (who !== "zoey") {
        const tag = floatingLetter(label);
        tag.position.set(0, fit.height + 0.42, 0);
        root.add(tag);
        const prev = badge;
        const shirt = badge;
        badge = shirt;
        tags.set(prev, tag);
      }
    },
    face(x, z) {
      const dx = x - root.position.x;
      const dz = z - root.position.z;
      if (dx * dx + dz * dz < 1e-4) return;
      aimed = true;
      // Local +Z is the nose.
      root.rotation.y = Math.atan2(dx, dz);
    },
    hand(out) {
      return out.copy(handWorld);
    },
    update(dt, camera) {
      const stepDt = Math.max(dt, 1e-4);
      age += dt;
      const moveX = havePrev ? root.position.x - prevX : 0;
      const moveZ = havePrev ? root.position.z - prevZ : 0;
      const moved = havePrev ? Math.hypot(moveX, moveZ) : 0;
      frameStep = moved;
      lastSpeed = havePrev ? moved / stepDt : 0;
      if (havePrev && age > 0.45) maxStep = Math.max(maxStep, moved);
      prevX = root.position.x;
      prevZ = root.position.z;
      havePrev = true;
      if (moved > 0.02) root.rotation.y = Math.atan2(moveX, moveZ);
      else if (!aimed) {
        const ax = root.position.x - camera.position.x;
        const az = root.position.z - camera.position.z;
        if (ax * ax + az * az > 0.25) root.rotation.y = Math.atan2(ax, az);
      }
      aimed = false;
      const traveling = !throwing && !actor.jumping && lastSpeed > 0.45;
      if (pose === "hide" || pose === "peek") crouch += dt;
      else {
        crouch = 0;
        stoodUp = false;
      }
      if ((pose === "hide" || pose === "peek") && crouch > 0.5) stoodUp = true;
      if (traveling) matchGait(lastSpeed);
      else if (!throwing) {
        if (stoodUp) {
          if (!current || current.getClip().name !== "idle") fadeTo("idle");
          actor.anim = "idle";
        }
        if (current) current.timeScale = 1;
      }
      mixer.update(throwing ? 0 : dt);
      model.updateMatrixWorld(true);
      let lowest = Number.POSITIVE_INFINITY;
      for (const name of footNames) {
        if (!bonePos(model, name, _a)) continue;
        lowest = Math.min(lowest, _a.y);
      }
      if (!actor.jumping && Number.isFinite(lowest) && lowest < root.position.y - 0.02) {
        model.position.y += root.position.y - 0.02 - lowest;
      }
      const footY = actor.jumping ? Math.max(0, root.position.y) : 0;
      if (bonePos(model, who === "zoey" ? "chest" : "hand_R", handWorld) && who !== "zoey") {
        /* hand_R is the throw hand */
      } else if (who === "zoey") {
        handWorld.set(root.position.x, root.position.y + 0.35, root.position.z);
      }
      knee = kneeForward(model, root, knees);
      let occluded = false;
      const world = root.parent;
      if (actor.hiding && world) {
        const chest = model.getObjectByName("chest") || model.getObjectByName("spine") || model;
        chest.getWorldPosition(_b);
        const origin = camera.position;
        const targets = [_b.clone(), _b.clone().add(new THREE.Vector3(0, -0.35, 0))];
        occluded = targets.some((target) => {
          _c.copy(target).sub(origin);
          const dist = _c.length();
          if (dist < 0.4) return false;
          _c.multiplyScalar(1 / dist);
          _ray.set(origin, _c);
          _ray.far = dist - 0.15;
          const hits = _ray.intersectObjects(world.children, true);
          return hits.some((hit) => {
            if (!hit.object.visible || hit.point.y < 0.22) return false;
            let node: THREE.Object3D | null = hit.object;
            while (node) {
              if (node === root) return false;
              node = node.parent;
            }
            return true;
          });
        });
      }
      actor.speed = lastSpeed;
      actor.footY = footY;
      actor.occluded = occluded;
      actor.step = frameStep;
      actor.planted = !actor.jumping && footY < 0.04;
      root.userData.height = fit.height;
      root.userData.knee = knee;
      root.userData.frameStep = frameStep;
      root.userData.dt = stepDt;
      reportBody({
        x: root.position.x,
        z: root.position.z,
        r: who === "zoey" ? 0.34 : who === "alien" ? 0.46 : 0.38,
        anim: actor.anim,
        speed: lastSpeed,
        footY,
        jumping: actor.jumping,
        hiding: actor.hiding,
        occluded,
        step: frameStep,
        who,
        height: fit.height,
        headShare: fit.headShare,
        knee,
        frameStep,
        dt: stepDt,
      });
    },
  };
  actor.setPose("idle");
  return actor;
}
