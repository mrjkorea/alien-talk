import * as THREE from "three";
import { isCorrectChoice } from "../curriculum/questions";
import { createActor, KIDS, makeBadge, type Actor, type Who } from "../render/cast";
import { trotZoey } from "../render/companion";
import { confetti, dust } from "../render/fx";
import { bigTrunk, buildDeepForest, crateStack, flapBird, hideBush, landedShip, makeBird, type Bird, type HideSpot } from "../render/scenery";
import type { Probe, Round, RoundHost } from "./rounds";

type SpotState = "hidden" | "peek" | "out" | "empty" | "flushed";

interface Spot {
  spot: HideSpot;
  x: number;
  z: number;
  id: string | null;
  who: Actor | null;
  hint: THREE.Mesh | null;
  hintS: number;
  side: number;
  state: SpotState;
  /** Seconds before a queued peek starts. */
  queued: number;
  peekT: number;
  shake: number;
  pop: number;
  popV: number;
  grow: number;
  kx: number;
  ky: number;
  kz: number;
  arc: { t: number; dur: number; fx: number; fy: number; fz: number; tx: number; tz: number; then: () => void } | null;
  cheerT: number;
}

const LEAVES = [0x7cc35a, 0xa8d86a, 0xf4b942, 0xe76f51, 0x95d5b2];
const SEATS: [number, number][] = [
  [-3.5, -0.6],
  [3.4, -1.0],
  [-1.3, -3.6],
  [1.9, -4.0],
  [-4.6, -4.6],
  [4.8, -4.8],
  [0.3, -6.8],
  [-2.8, -7.2],
];
const TOP: Record<string, number> = { bush: 1.9, crate: 2.5, trunk: 2.3, ship: 2.6 };

function shuffled<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function badgesOf(actor: Actor): THREE.Object3D[] {
  const found: THREE.Object3D[] = [];
  actor.root.traverse((obj) => {
    if (obj.name === "badge") found.push(obj);
  });
  return found;
}

export function hideRound(host: RoundHost): Round {
  const { stage, juice } = host;
  const forest = buildDeepForest();
  stage.world.add(forest.group);
  stage.setSky(0x5fb4ff, 0xc9f0d4, 0xfff1c9);
  stage.setFog(0xbfe3c6, 12, 40);

  const alien = createActor("alien");
  let x = 0;
  let z = 3.0;
  let y = 0;
  let vy = 0;
  let goal: { x: number; z: number } | null = null;
  let goalSpot: Spot | null = null;
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.4, 0, 4.0);
  stage.world.add(zoey.root);

  const spots: Spot[] = [];
  const watchers: { who: Actor; x: number; z: number }[] = [];
  const flyers: { bird: Bird; t: number; vx: number; vz: number; y: number; px: number; pz: number }[] = [];
  let peekTimer = 3;
  let lastPeek: Spot | null = null;
  let leafAcc = 0;
  let clock = 0;
  let slow = 0;
  let celebrateT = 0;
  let focus: { x: number; z: number; t: number } | null = null;
  let found: Spot | null = null;
  let revealing = false;

  function clearSpots(): void {
    for (const spot of spots) {
      spot.spot.group.removeFromParent();
      spot.who?.root.removeFromParent();
      spot.hint?.removeFromParent();
    }
    spots.length = 0;
    for (const w of watchers) w.who.root.removeFromParent();
    watchers.length = 0;
  }

  function layout(): void {
    clearSpots();
    const q = host.question();
    const extra = Math.min(3, 1 + Math.floor(host.heat() * 0.75));
    const count = Math.min(SEATS.length, Math.max(KIDS.length, q.choices.length + extra));
    const seats = shuffled(SEATS).filter(([sx, sz]) => Math.hypot(sx - x, sz - z) > 2.6).slice(0, count);
    while (seats.length < count) seats.push(SEATS[seats.length]);
    const kids = shuffled(KIDS);
    const order = shuffled(seats.map((_, i) => i));
    const used = new Set<Who>();
    // The ship always lands somewhere, then a mix of bushes, crates and big trunks.
    const kinds = ["ship", ...shuffled(["bush", "bush", "crate", "trunk", "bush", "crate", "trunk"])].slice(0, count);
    seats.forEach(([sx, sz], i) => {
      const kind = kinds[i];
      const spot = kind === "ship" ? landedShip() : kind === "crate" ? crateStack() : kind === "trunk" ? bigTrunk(i + 3) : hideBush(i + Math.floor(Math.random() * 50));
      spot.group.position.set(sx, 0, sz);
      spot.group.rotation.y = (Math.random() - 0.5) * 0.4;
      spot.group.scale.setScalar(0.01);
      stage.world.add(spot.group);
      const slot = order.indexOf(i);
      const choice = slot < q.choices.length ? q.choices[slot] : null;
      let who: Actor | null = null;
      let hint: THREE.Mesh | null = null;
      if (choice) {
        hint = makeBadge(choice.label, 0.9);
        hint.position.set(sx, TOP[kind], sz);
        hint.scale.setScalar(0.01);
        stage.world.add(hint);
        const name = kids.find((kid) => !used.has(kid)) || kids[slot % kids.length];
        used.add(name);
        who = createActor(name);
        who.setBadge(choice.label);
        who.setPose("hide");
        stage.world.add(who.root);
      }
      const item: Spot = {
        spot,
        x: sx,
        z: sz,
        id: choice ? choice.id : null,
        who,
        hint,
        hintS: 0,
        side: sx > 0 ? -1 : 1,
        state: who ? "hidden" : "empty",
        queued: who ? 0.7 + slot * 0.35 : -1,
        peekT: 0,
        shake: 0.6,
        pop: 0,
        popV: 0,
        grow: -i * 0.06,
        kx: sx,
        ky: -1.7,
        kz: sz - 0.5,
        arc: null,
        cheerT: 0,
      };
      const tag = `hide:${spots.length}`;
      spot.group.traverse((obj) => {
        obj.userData.pick = tag;
      });
      who?.root.traverse((obj) => {
        obj.userData.pick = tag;
      });
      hint?.traverse((obj) => {
        obj.userData.pick = tag;
      });
      spots.push(item);
    });
    KIDS.forEach((name, i) => {
      if (used.has(name)) return;
      const who = createActor(name);
      const side = i % 2 === 0 ? -1 : 1;
      const wx = side * 3.4;
      const wz = 1.15;
      who.setPose("cheer");
      who.root.position.set(wx, 0, wz);
      stage.world.add(who.root);
      watchers.push({ who, x: wx, z: wz });
    });
    alien.setBadge(null);
    peekTimer = 3.2;
    revealing = false;
    found = null;
  }

  function leaves(px: number, py: number, pz: number, n: number): void {
    stage.fx.burst(px, py, pz, n, { colors: LEAVES, speed: 2.6, up: 3.2, life: 1.4, size: 0.3, g: 1.6, spread: 1.4 });
  }

  function rustle(spot: Spot, amount = 1): void {
    spot.shake = Math.max(spot.shake, amount);
    if (spot.spot.kind !== "ship") leaves(spot.x, 1.2, spot.z, 6);
    else stage.fx.burst(spot.x, 1.1, spot.z, 6, { colors: [0x9ee7ff, 0xffffff, 0xffd166], speed: 1.8, up: 2, life: 0.8, size: 0.22, g: 0.4 });
    juice.step();
  }

  function flush(spot: Spot): void {
    const bird = makeBird(Math.random() > 0.5 ? 0xff7b54 : 0x3a86ff);
    bird.root.position.set(spot.x, 1.2, spot.z);
    stage.world.add(bird.root);
    const a = Math.random() * Math.PI * 2;
    flyers.push({ bird, t: 0, vx: Math.cos(a) * 3, vz: -2 - Math.random() * 2, y: 1.2, px: spot.x, pz: spot.z });
  }

  function reveal(spot: Spot): void {
    if (revealing || host.busy()) return;
    if (spot.state === "out" || spot.state === "flushed") return;
    spot.shake = 1.8;
    spot.popV += 9;
    dust(stage.fx, spot.x, 0.25, spot.z + 0.6, 16);
    leaves(spot.x, 1.3, spot.z, spot.spot.kind === "ship" ? 4 : 18);
    stage.kick(0.32);
    stage.punch();
    juice.whoosh();
    slow = 0.28;
    focus = { x: spot.x, z: spot.z, t: 1.5 };
    goal = null;
    goalSpot = null;
    if (spot.state === "empty") {
      spot.state = "flushed";
      flush(spot);
      juice.tap();
      return;
    }
    revealing = true;
    const who = spot.who as Actor;
    spot.state = "out";
    who.setPose("jump");
    const toward = Math.sign(x - spot.x) || spot.side;
    const tx = spot.x + toward * (spot.spot.half + 0.7);
    const tz = spot.z + 0.15;
    spot.arc = {
      t: 0,
      dur: 0.42,
      fx: spot.kx,
      fy: spot.ky,
      fz: spot.kz,
      tx,
      tz,
      then: () => {
        revealing = false;
        dust(stage.fx, tx, 0.1, tz, 10);
        who.kick(-0.3);
        juice.land();
        if (!spot.id) {
          who.setPose("cheer");
          spot.cheerT = 1.3;
          juice.tap();
          stage.fx.burst(tx, 1.6, tz, 10, { colors: [0xffd166, 0xff8fab, 0x8ecae6], speed: 2, up: 3, life: 0.8, size: 0.25, g: 2 });
          return;
        }
        const right = isCorrectChoice(host.question(), spot.id as string);
        if (right) {
          found = spot;
          who.setPose("cheer");
          spot.cheerT = 99;
          host.correct();
        } else {
          who.setPose("talk");
          spot.cheerT = 0;
          host.wrong(spot.id as string);
        }
      },
    };
  }

  function nearestSpot(maxGap: number): Spot | null {
    let best: Spot | null = null;
    let bestD = Infinity;
    for (const spot of spots) {
      if (spot.state === "out" || spot.state === "flushed") continue;
      const d = Math.hypot(spot.x - x, spot.z - z) - spot.spot.radius;
      if (d < maxGap && d < bestD) {
        best = spot;
        bestD = d;
      }
    }
    return best;
  }

  const raycaster = new THREE.Raycaster();
  const eye = new THREE.Vector3();
  const aimAt = new THREE.Vector3();
  const worldPt = new THREE.Vector3();

  function discFar(px: number, py: number, pz: number): number {
    const dist = stage.camera.position.distanceTo(worldPt.set(px, py, pz));
    return THREE.MathUtils.clamp(dist * 0.11, 0.9, 1.35);
  }

  function fadeBlockers(px: number, py: number, pz: number): void {
    eye.set(px, py, pz);
    const goals: THREE.Vector3[] = [new THREE.Vector3(x, 1.35, z)];
    zoey.root.getWorldPosition(worldPt);
    goals.push(new THREE.Vector3(worldPt.x, Math.max(0.55, worldPt.y + 0.45), worldPt.z));
    for (const spot of spots) {
      if (spot.who && (spot.state === "peek" || spot.state === "out")) goals.push(new THREE.Vector3(spot.kx, Math.max(0.85, spot.ky + 1.05), spot.kz));
      if (spot.hint?.visible) goals.push(spot.hint.getWorldPosition(new THREE.Vector3()));
    }
    const blocked = new Set<THREE.Object3D>();
    const roots = [forest.group, ...spots.map((spot) => spot.spot.group)];
    for (const goal of goals) {
      aimAt.copy(goal).sub(eye);
      const dist = aimAt.length();
      if (dist < 0.25) continue;
      raycaster.set(eye, aimAt.multiplyScalar(1 / dist));
      raycaster.far = dist - 0.25;
      for (const hit of raycaster.intersectObjects(roots, true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node) {
          if (node.userData.occlude) {
            blocked.add(node);
            break;
          }
          node = node.parent;
        }
      }
    }
    const groups: THREE.Object3D[] = [];
    forest.group.traverse((obj) => {
      if (obj.userData.occlude) groups.push(obj);
    });
    for (const spot of spots) if (spot.spot.group.userData.occlude) groups.push(spot.spot.group);
    for (const group of groups) {
      group.getWorldPosition(worldPt);
      if (worldPt.distanceTo(eye) < 2.2) blocked.add(group);
      const on = blocked.has(group);
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of list) {
          if (!mat || !("opacity" in mat)) continue;
          const std = mat as THREE.MeshStandardMaterial;
          const data = std.userData as { baseOpacity?: number };
          if (data.baseOpacity == null) data.baseOpacity = std.opacity;
          const goalOp = on ? Math.min(0.07, data.baseOpacity) : data.baseOpacity;
          std.transparent = true;
          std.opacity += (goalOp - std.opacity) * 0.5;
          std.depthWrite = std.opacity > 0.55;
        }
      });
    }
  }

  function screen(px: number, py: number, pz: number): { sx: number; sy: number } {
    const v = new THREE.Vector3(px, py, pz).project(stage.camera);
    return { sx: ((v.x + 1) / 2) * window.innerWidth, sy: ((1 - v.y) / 2) * window.innerHeight };
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      celebrateT = 2;
      alien.setPose("cheer");
      alien.kick(0.32);
      zoey.setPose("cheer");
      juice.cheer();
      stage.kick(0.45);
      const at = found ? { x: found.kx, z: found.kz } : { x, z };
      confetti(stage.fx, at.x, 2.2, at.z - 0.3, 34);
      confetti(stage.fx, x, 2.0, z - 0.6, 16);
      for (const spot of spots) if (spot.state === "out" && spot !== found && spot.who) {
        spot.who.setPose("cheer");
        spot.cheerT = 2;
      }
    },
    celebrateHold() {
      return 2.2;
    },
    update(rawDt, input, t) {
      clock += rawDt;
      const dt = slow > 0 ? rawDt * 0.35 : rawDt;
      slow = Math.max(0, slow - rawDt);
      forest.tick(clock, dt);
      const busy = host.busy();

      // Ambient leaves and pollen drifting through the light.
      leafAcc += dt * (stage.quality === "high" ? 7 : 3);
      while (leafAcc > 1) {
        leafAcc -= 1;
        stage.fx.emit({
          x: x + (Math.random() - 0.5) * 14,
          y: 4 + Math.random() * 3,
          z: z - 2 - Math.random() * 9,
          vx: 0.35 + Math.random() * 0.4,
          vy: -0.2,
          vz: 0.25,
          g: 0.22,
          drag: 0.25,
          life: 5,
          size: 0.22,
          color: LEAVES[Math.floor(Math.random() * LEAVES.length)],
        });
        if (Math.random() < 0.35)
          stage.fx.emit({ x: x + (Math.random() - 0.5) * 8, y: 0.6 + Math.random() * 2, z: z - 1 - Math.random() * 6, vy: 0.05, g: -0.04, drag: 0.6, life: 3, size: 0.12, color: 0xfff3b0 });
      }

      // Movement: arrows, click on ground, or click a hiding spot to run to it.
      const speed = 6.8;
      let mx = 0;
      let mz = 0;
      if (input.left) mx -= 1;
      if (input.right) mx += 1;
      if (input.up) mz -= 1;
      if (input.down) mz += 1;
      if (mx || mz) {
        goal = null;
        goalSpot = null;
      }
      if (input.move) {
        goal = { ...input.move };
        goalSpot = null;
      }
      if (input.pickId && input.pickId.startsWith("hide:")) {
        const spot = spots[Number(input.pickId.slice(5))];
        if (spot && spot.state !== "out" && spot.state !== "flushed") {
          juice.tap();
          rustle(spot, 0.5);
          if (Math.hypot(spot.x - x, spot.z - z) - spot.spot.radius < 1.6) reveal(spot);
          else {
            goalSpot = spot;
            const dx = x - spot.x;
            const dz = z - spot.z;
            const d = Math.hypot(dx, dz) || 1;
            goal = { x: spot.x + (dx / d) * (spot.spot.radius + 0.4), z: spot.z + (dz / d) * (spot.spot.radius + 0.4) };
          }
        }
      }
      if (goal) {
        const dx = goal.x - x;
        const dz = goal.z - z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.12) {
          goal = null;
          if (goalSpot) reveal(goalSpot);
          goalSpot = null;
        } else {
          mx = dx / dist;
          mz = dz / dist;
        }
      }
      const len = Math.hypot(mx, mz);
      const moving = len > 0.01 && celebrateT <= 0;
      if (moving) {
        x += (mx / len) * speed * dt;
        z += (mz / len) * speed * dt;
      }
      x = Math.max(-6.5, Math.min(6.5, x));
      z = Math.max(-9.5, Math.min(4.6, z));
      // Bumping into a hiding spot opens it; otherwise you slide round it.
      for (const spot of spots) {
        const dx = x - spot.x;
        const dz = z - spot.z;
        const d = Math.hypot(dx, dz) || 0.001;
        const r = spot.spot.radius;
        if (d < r) {
          if (moving && !busy && !revealing && (spot.state === "hidden" || spot.state === "peek" || spot.state === "empty")) reveal(spot);
          x = spot.x + (dx / d) * r;
          z = spot.z + (dz / d) * r;
        }
      }
      // Space: a hop, which also opens the nearest spot if one is close.
      if (input.actPressed) {
        const near = nearestSpot(1.3);
        if (near && !busy) reveal(near);
        else if (y <= 0) {
          vy = 5.4;
          juice.whoosh();
          alien.kick(0.25);
        }
      }
      if (y > 0 || vy > 0) {
        vy -= 16 * dt;
        y += vy * dt;
        if (y <= 0) {
          y = 0;
          vy = 0;
          alien.kick(-0.25);
          dust(stage.fx, x, 0.05, z, 8);
          juice.land();
        }
      }
      alien.root.position.set(x, y, z);
      if (celebrateT > 0) {
        celebrateT -= rawDt;
        alien.setPose("cheer");
      } else alien.setPose(y > 0.05 ? "jump" : moving ? "run" : "idle");
      alien.update(dt, stage.camera);

      trotZoey(zoey, x, z, dt, clock);
      if (celebrateT > 0) zoey.setPose("cheer");
      zoey.update(dt, stage.camera);
      for (const w of watchers) {
        if (celebrateT > 0) w.who.setPose("cheer");
        w.who.update(dt, stage.camera);
      }

      // Peeks: a rustle, then a kid sneaks a look so the letter shows.
      const heat = host.heat();
      peekTimer -= dt;
      if (peekTimer <= 0) {
        const hidden = spots.filter((s) => s.state === "hidden" && s.queued < 0 && s !== lastPeek);
        const pick = hidden[Math.floor(Math.random() * hidden.length)] || spots.find((s) => s.state === "hidden");
        if (pick) {
          rustle(pick, 0.9);
          pick.queued = 0.28;
          lastPeek = pick;
        }
        const empties = spots.filter((s) => s.state === "empty");
        if (empties.length && Math.random() < 0.4 + heat * 0.12) rustle(empties[Math.floor(Math.random() * empties.length)], 0.7);
        peekTimer = Math.max(0.9, 2.3 - heat * 0.35) * (0.8 + Math.random() * 0.4);
      }

      for (const spot of spots) {
        // Grow in when the round lays out.
        spot.grow = Math.min(1, spot.grow + dt * 2.6);
        const gk = Math.max(0, spot.grow);
        const g = gk <= 0 ? 0.01 : 1 + 2.70158 * Math.pow(gk - 1, 3) + 1.70158 * Math.pow(gk - 1, 2);
        // Springy pop on reveal.
        spot.popV += -spot.pop * 180 * dt;
        spot.popV *= Math.exp(-dt * 10);
        spot.pop += spot.popV * dt;
        const s = Math.max(0.01, g) * (spot.spot.kind === "ship" ? 0.9 : 1);
        spot.spot.group.scale.set(s * (1 - spot.pop * 0.04), s * (1 + spot.pop * 0.06), s * (1 - spot.pop * 0.04));
        // Sway: an idle breeze plus a shake when something moves inside.
        spot.shake = Math.max(0, spot.shake - dt * (1.6 + heat * 0.2));
        const breeze = spot.spot.kind === "bush" ? Math.sin(clock * 1.3 + spot.x) * 0.015 : 0;
        spot.spot.group.rotation.z = breeze + Math.sin(clock * (24 + heat * 3)) * spot.shake * 0.07;
        spot.spot.group.rotation.x = Math.cos(clock * 21) * spot.shake * 0.04;
        spot.spot.group.traverse((obj) => {
          const blink = obj.userData.blink as number | undefined;
          if (blink != null && obj instanceof THREE.Mesh) (obj.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + 0.6 * Math.max(0, Math.sin(clock * 5 + blink));
        });

        const who = spot.who;
        if (!who) continue;
        if (spot.queued >= 0) {
          spot.queued -= dt;
          if (spot.queued < 0 && spot.state === "hidden") {
            spot.state = "peek";
            spot.peekT = 1.5;
          }
        }
        // Walking close makes the kid behind it peek.
        const near = Math.hypot(spot.x - x, spot.z - z) - spot.spot.radius < 1.5;
        if (spot.state === "hidden" && near && !busy) {
          spot.state = "peek";
          spot.peekT = 0.6;
          rustle(spot, 0.6);
        }
        if (spot.state === "peek") {
          if (near) spot.peekT = Math.max(spot.peekT, 0.3);
          spot.peekT -= dt;
          if (spot.peekT <= 0) spot.state = "hidden";
        }
        if (spot.arc) {
          const a = spot.arc;
          a.t += dt;
          const k = Math.min(1, a.t / a.dur);
          spot.kx = a.fx + (a.tx - a.fx) * k;
          spot.kz = a.fz + (a.tz - a.fz) * k;
          const base = a.fy + (0 - a.fy) * Math.min(1, k * 1.6);
          spot.ky = base + Math.sin(k * Math.PI) * 1.1;
          if (k >= 1) {
            spot.arc = null;
            spot.ky = 0;
            a.then();
          }
        } else if (spot.state === "out") {
          spot.cheerT -= dt;
          spot.ky = 0;
          if (spot.cheerT > 0) who.setPose("cheer");
          else if (!busy) who.setPose("idle");
        } else {
          const peeking = spot.state === "peek";
          const kind = spot.spot.kind;
          const peekX = kind === "trunk" ? spot.side * 0.78 : kind === "bush" ? spot.side * 0.35 : spot.side * 0.15;
          const peekY = kind === "trunk" ? -0.1 : kind === "bush" ? 0.35 : kind === "crate" ? 0.75 : 0.4;
          const tx = spot.x + (peeking ? peekX : spot.side * 0.1);
          const ty = peeking ? peekY : -1.7;
          const tz = spot.z - (kind === "ship" ? 1.1 : kind === "trunk" ? 0.75 : 0.6);
          const k = 1 - Math.exp(-dt * 11);
          spot.kx += (tx - spot.kx) * k;
          spot.ky += (ty - spot.ky) * k;
          spot.kz += (tz - spot.kz) * k;
          who.setPose("hide");
        }
        const showShirt = spot.state === "peek" || spot.state === "out";
        for (const badge of badgesOf(who)) badge.visible = showShirt;
        if (spot.hint) {
          const want = spot.state === "out" ? 0 : 1;
          spot.hintS += (want - spot.hintS) * Math.min(1, dt * (want ? 14 : 9));
          const pop = want ? 1 + Math.sin(Math.min(1, spot.hintS) * Math.PI) * 0.25 : 1;
          spot.hint.visible = spot.hintS > 0.03;
          const far = discFar(spot.hint.position.x, spot.hint.position.y, spot.hint.position.z);
          spot.hint.scale.setScalar(Math.max(0.01, spot.hintS * pop * far));
          spot.hint.position.y = TOP[spot.spot.kind] + Math.sin(clock * 4 + spot.x) * 0.08;
          spot.hint.quaternion.copy(stage.camera.quaternion);
        }
        who.root.position.set(spot.kx, spot.ky, spot.kz);
        who.update(dt, stage.camera);
      }

      // Birds flushed out of empty spots.
      for (let i = flyers.length - 1; i >= 0; i--) {
        const f = flyers[i];
        f.t += dt;
        f.y += (2.5 + f.t * 2) * dt;
        f.px += f.vx * dt;
        f.pz += f.vz * dt;
        f.bird.root.position.set(f.px, f.y, f.pz);
        f.bird.root.rotation.y = Math.atan2(-f.vx, -f.vz);
        flapBird(f.bird, clock, 26);
        if (f.t > 3) {
          f.bird.root.removeFromParent();
          flyers.splice(i, 1);
        }
      }

      // Camera: close behind the alien, leaning toward whatever was just found.
      let px = x * 0.6;
      let py = 3.6;
      let pz = z + 6.1;
      let lx = x * 0.85;
      let ly = 0.9;
      let lz = z - 3.0;
      if (found && celebrateT > 0) {
        const mx2 = (found.kx + x) / 2;
        const mz2 = (found.kz + z) / 2;
        const spread = Math.hypot(found.kx - x, found.kz - z);
        px = mx2 * 0.9;
        py = 2.6;
        pz = Math.max(found.kz, z) + 5.2 + spread * 0.45;
        lx = mx2;
        ly = 1.1;
        lz = mz2 - 0.4;
      } else if (focus) {
        focus.t -= rawDt;
        const w = Math.min(1, focus.t * 2) * 0.55;
        lx += (focus.x - lx) * w;
        lz += (focus.z - lz) * w * 0.6;
        px += (focus.x * 0.5 - px) * w * 0.5;
        pz -= 1.1 * w;
        py -= 0.35 * w;
        if (focus.t <= 0) focus = null;
      }
      stage.aim({ pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(lx, ly, lz), fov: 42 });
      fadeBlockers(px, py, pz);
      void t;
    },
    probe(): Probe {
      return {
        kind: "hide",
        x,
        y,
        z,
        targets: spots
          .filter((spot) => spot.id && spot.state !== "out")
          .map((spot) => ({ id: spot.id as string, x: spot.x, y: 1, z: spot.z, ...screen(spot.x, 0.9, spot.z) })),
      };
    },
    destroy() {
      clearSpots();
      forest.group.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const f of flyers) f.bird.root.removeFromParent();
    },
  };
}
