import * as THREE from "three";
import { isCorrectChoice, type Question } from "../curriculum/questions";
import { createActor, KIDS, type Actor, type Who } from "../render/cast";
import { trotZoey } from "../render/companion";
import { confetti, dust } from "../render/fx";
import type { Juice } from "../render/juice";
import { buildGym, buildPlayground, buildStreet } from "../render/places";
import type { Stage } from "../render/stage";
import type { GameId } from "./world";
import { collectBlocks, createChase, createMover, separate, slide, steer, type Bounds, type Solid } from "./feel";
import { hideRound } from "./hide";
import { hopRound } from "./hop";

export interface FeelInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  act: boolean;
  actPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  stickX: number;
  stickZ: number;
  move: { x: number; z: number } | null;
  pickId: string | null;
}

export interface Probe {
  kind: string;
  x: number;
  y: number;
  z: number;
  targets: { id: string; x: number; y: number; z: number; sx?: number; sy?: number }[];
  called?: string | null;
  row?: number;
  lane?: number;
}

export interface RoundHost {
  stage: Stage;
  juice: Juice;
  question: () => Question;
  busy: () => boolean;
  heat: () => number;
  correct: () => void;
  wrong: (id: string) => void;
  hear: (id: string) => void;
}

export interface Round {
  update(dt: number, input: FeelInput, t: number): void;
  retarget(): void;
  celebrate(): void;
  /**
   * Seconds to leave this round on screen after celebrate(), so a hop home
   * or a reveal can finish. Omit it and the director waits 0.62s, as before.
   */
  celebrateHold?(): number;
  probe(): Probe;
  destroy(): void;
}

function settle(root: THREE.Object3D, radius: number, solids: Solid[], bounds: Bounds): void {
  const next = slide(root.position.x, root.position.z, radius, solids, bounds);
  root.position.x = next.x;
  root.position.z = next.z;
}

export function createRound(game: GameId, host: RoundHost): Round {
  if (game === "dodgeball") return dodgeball(host);
  if (game === "tag") return tag(host);
  if (game === "simon") return simon(host);
  if (game === "hide") return hideRound(host);
  return hopRound(host);
}

function dodgeball(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildGym();
  stage.world.add(place);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(12.2, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xf7f7f2 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.025, -1.15);
  stage.world.add(line);
  stage.setSky(0x8ecae6, 0xfff1d0, 0xf6d7a8);
  stage.setFog(0xf6e2c4, 16, 32);
  const alien = createActor("alien");
  let x = 0;
  let y = 0;
  let z = 1.7;
  alien.root.position.set(x, 0, z);
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-4.7, 0, 2.4);
  stage.world.add(zoey.root);
  let vy = 0;
  let goal: { x: number; z: number } | null = null;
  const solids = collectBlocks(place);
  solids.push({ x: 0, z: -1.15, hx: 6.4, hz: 0.16 });
  const body = createMover(0, 1.7);
  const chase = createChase(0, 1.7, 6.6, 3.2);
  const half: Bounds = { minX: -5.7, maxX: 5.7, minZ: -0.9, maxZ: 3.5 };
  const throwers: { id: string; who: Actor; x: number; z: number; wind: number; pose: number }[] = [];
  const balls: {
    id: string;
    mesh: THREE.Group;
    shadow: THREE.Mesh;
    x: number;
    y: number;
    z: number;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    t: number;
    dur: number;
  }[] = [];
  let gap = 1.3;
  let cursor = 0;

  function layout(): void {
    for (const kid of throwers) kid.who.root.removeFromParent();
    throwers.length = 0;
    const q = host.question();
    const n = q.choices.length;
    q.choices.forEach((choice, i) => {
      const who = createActor(KIDS[i % KIDS.length]);
      const kx = n <= 1 ? 0 : -2.7 + (i * 5.4) / (n - 1);
      const kz = -4.15;
      who.setBadge(choice.label);
      who.root.position.set(kx, 0, kz);
      who.root.userData.pick = choice.id;
      stage.world.add(who.root);
      throwers.push({ id: choice.id, who, x: kx, z: kz, wind: 0, pose: 0 });
    });
  }

  function toss(kid: (typeof throwers)[number]): void {
    const group = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xd83a3a, roughness: 0.42 }),
    );
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.045, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.5 }),
    );
    stripe.rotation.x = Math.PI / 2;
    group.add(sphere, stripe);
    group.userData.pick = kid.id;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 16),
      new THREE.MeshBasicMaterial({ color: 0x1b2830, transparent: true, opacity: 0.28 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    stage.world.add(group, shadow);
    const x1 = THREE.MathUtils.clamp(x + (Math.random() - 0.5) * 0.7, half.minX + 0.4, half.maxX - 0.4);
    const z1 = THREE.MathUtils.clamp(z, half.minZ + 0.2, half.maxZ - 0.3);
    balls.push({
      id: kid.id,
      mesh: group,
      shadow,
      x: kid.x,
      y: 1.15,
      z: kid.z + 0.35,
      x0: kid.x,
      z0: kid.z + 0.35,
      x1,
      z1,
      t: 0,
      dur: 1.85,
    });
  }

  function take(ball: (typeof balls)[number], caught: boolean): void {
    ball.mesh.removeFromParent();
    ball.shadow.removeFromParent();
    balls.splice(balls.indexOf(ball), 1);
    if (caught && isCorrectChoice(host.question(), ball.id)) {
      confetti(stage.fx, ball.x, ball.y, ball.z, 22);
      stage.kick(0.4);
      stage.punch();
      juice.whoosh();
      alien.setPose("catch");
      alien.kick(-0.16);
      host.correct();
    } else {
      juice.whoosh();
      alien.kick(-0.12);
      host.wrong(ball.id);
    }
  }

  return {
    retarget() {
      for (const ball of balls) {
        ball.mesh.removeFromParent();
        ball.shadow.removeFromParent();
      }
      balls.length = 0;
      layout();
      gap = 1.15;
      cursor = 0;
    },
    celebrate() {
      alien.setPose("cheer");
      alien.kick(0.2);
      for (const kid of throwers) kid.who.setPose("cheer");
    },
    update(dt, input) {
      if (input.pickId) {
        const ball = balls.find((item) => item.id === input.pickId);
        if (ball) goal = { x: ball.x, z: Math.max(half.minZ + 0.15, Math.min(half.maxZ - 0.2, z)) };
      }
      const stepped = steer(body, dt, input, goal, chase.yaw, 6.6, 0.42, solids, half);
      goal = stepped.goal;
      x = body.x;
      z = body.z;
      const grounded = y <= 0.001;
      if (input.actPressed && grounded) {
        vy = 6.4;
        alien.setPose("jump");
        juice.whoosh();
      }
      vy -= 16 * dt;
      y += vy * dt;
      if (y <= 0) {
        if (!grounded) {
          juice.land();
          dust(stage.fx, x, 0.1, z, 8);
          alien.kick(-0.16);
        }
        y = 0;
        vy = 0;
      }
      if (y > 0.15) alien.setPose("jump");
      else if (!host.busy()) alien.setPose(stepped.moving ? "run" : "idle");
      alien.root.position.set(x, y, z);
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, performance.now() / 1000);
      settle(zoey.root, 0.34, solids, { minX: -5.9, maxX: 5.9, minZ: -0.7, maxZ: 3.6 });
      zoey.update(dt, stage.camera);

      if (!host.busy()) {
        for (const kid of throwers) {
          if (kid.wind > 0) {
            kid.wind -= dt;
            kid.who.setPose("dodge");
            if (kid.wind <= 0) {
              toss(kid);
              kid.pose = 0.35;
            }
          } else if (kid.pose > 0) {
            kid.pose -= dt;
            kid.who.setPose("cheer");
          } else kid.who.setPose("idle");
        }
        gap -= dt;
        if (gap <= 0 && balls.length < 2 && throwers.length) {
          const kid = throwers[cursor % throwers.length];
          cursor += 1;
          if (kid.wind <= 0) kid.wind = 0.48;
          gap = 2.35;
        }
      }
      for (const kid of throwers) kid.who.update(dt, stage.camera);

      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        ball.t += dt / ball.dur;
        if (ball.t >= 1) {
          ball.mesh.removeFromParent();
          ball.shadow.removeFromParent();
          balls.splice(i, 1);
          continue;
        }
        const u = ball.t;
        ball.x = ball.x0 + (ball.x1 - ball.x0) * u;
        ball.z = ball.z0 + (ball.z1 - ball.z0) * u;
        ball.y = 1.05 + Math.sin(u * Math.PI) * 2.05;
        ball.mesh.position.set(ball.x, ball.y, ball.z);
        ball.mesh.rotation.x += dt * 4;
        ball.shadow.position.set(ball.x, 0.03, ball.z);
        const lift = 1 - Math.min(1, ball.y / 3.2);
        ball.shadow.scale.setScalar(0.55 + lift * 0.7);
        (ball.shadow.material as THREE.MeshBasicMaterial).opacity = 0.12 + lift * 0.22;
        const close = Math.hypot(ball.x - x, ball.z - z) < 0.7 && ball.y < 1.65 && ball.y > 0.45;
        if (!host.busy() && close) {
          take(ball, true);
          break;
        }
      }
      chase.follow(stage, body, dt, 40);
    },
    probe() {
      return { kind: "dodgeball", x, y, z, targets: balls.map((ball) => ({ id: ball.id, x: ball.x, y: ball.y, z: ball.z })) };
    },
    destroy() {
      place.removeFromParent();
      line.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const kid of throwers) kid.who.root.removeFromParent();
      for (const ball of balls) {
        ball.mesh.removeFromParent();
        ball.shadow.removeFromParent();
      }
    },
  };
}

function tag(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildPlayground();
  stage.world.add(place);
  stage.setSky(0x3aa0ff, 0xb7e4ff, 0xfff6d8);
  stage.setFog(0xd4f0ff, 18, 36);
  const alien = createActor("alien");
  let x = 0;
  let z = 2.2;
  let goal: { x: number; z: number } | null = null;
  const solids = collectBlocks(place);
  const body = createMover(0, 2.2);
  const chase = createChase(0, 2.2, 8.2, 3.85);
  const yard: Bounds = { minX: -6.1, maxX: 6.1, minZ: -9.0, maxZ: 3.1 };
  const covers = [
    { x: -2.1, z: -6.5 },
    { x: 2.1, z: -6.5 },
    { x: 4.7, z: -6.3 },
    { x: -4.5, z: -5.1 },
    { x: 0.1, z: -8.1 },
  ];
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.85, 0, 0.15);
  stage.world.add(zoey.root);
  const kids: {
    id: string;
    who: Actor;
    x: number;
    z: number;
    phase: number;
    dodge: number;
    bench: boolean;
    mode: "roam" | "flee" | "hide" | "peek";
    tx: number;
    tz: number;
    wait: number;
    vx: number;
    vz: number;
    hop: number;
  }[] = [];

  function layout(): void {
    for (const kid of kids) kid.who.root.removeFromParent();
    kids.length = 0;
    const q = host.question();
    const choices = q.choices;
    const slots = [
      [-4.05, -0.25],
      [4.05, -0.25],
      [-2.45, -2.2],
      [2.45, -2.2],
    ];
    choices.forEach((choice, i) => {
      const who = createActor(KIDS[i % KIDS.length]);
      who.setBadge(choice.label);
      who.root.userData.pick = choice.id;
      const slot = slots[i % slots.length];
      const kx = slot[0];
      const kz = slot[1];
      who.root.position.set(kx, 0, kz);
      stage.world.add(who.root);
      kids.push({
        id: choice.id,
        who,
        x: kx,
        z: kz,
        phase: i * 1.7,
        dodge: 0,
        bench: false,
        mode: "roam",
        tx: kx,
        tz: kz - 1.5,
        wait: 0.4 + i * 0.2,
        vx: 0,
        vz: 0,
        hop: 0,
      });
    });
    KIDS.slice(choices.length).forEach((name, i) => {
      const who = createActor(name);
      const side = i % 2 === 0 ? -1 : 1;
      const kx = side * 2.15;
      const kz = -2.35;
      who.setPose("cheer");
      who.root.position.set(kx, 0, kz);
      stage.world.add(who.root);
      kids.push({ id: "", who, x: kx, z: kz, phase: 0, dodge: 0, bench: true, mode: "roam", tx: kx, tz: kz, wait: 0, vx: 0, vz: 0, hop: 0 });
    });
  }

  function tagKid(kid: (typeof kids)[number]): void {
    if (!kid.id) return;
    kid.who.setPose("cheer");
    kid.who.kick(0.4);
    kid.hop = 0.38;
    confetti(stage.fx, kid.x, 1.2, kid.z, 24);
    stage.kick(0.45);
    stage.punch();
    juice.whoosh();
    alien.setPose("catch");
    if (isCorrectChoice(host.question(), kid.id)) host.correct();
    else host.wrong(kid.id);
  }

  function pickRoam(kid: (typeof kids)[number]): void {
    kid.mode = "roam";
    kid.tx = (Math.random() * 2 - 1) * 4.4;
    kid.tz = -0.6 - Math.random() * 6.4;
    kid.wait = 0.5 + Math.random() * 1.2;
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input, t) {
      for (const kid of kids) {
        if (kid.bench) {
          kid.who.setPose("cheer");
          kid.who.update(dt, stage.camera);
          continue;
        }
        const dx = kid.x - x;
        const dz = kid.z - z;
        const dist = Math.hypot(dx, dz) || 0.001;
        if (dist < 3.5) kid.mode = "flee";
        else if (kid.mode === "flee") {
          const cover = covers.slice().sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z))[0];
          kid.mode = "hide";
          kid.tx = cover.x;
          kid.tz = cover.z;
          kid.wait = 0.7 + Math.random() * 0.8;
        }
        if (kid.mode === "roam" && Math.hypot(kid.tx - kid.x, kid.tz - kid.z) < 0.45) {
          kid.wait -= dt;
          if (kid.wait <= 0) {
            if (Math.random() < 0.45) {
              const cover = covers[Math.floor(Math.random() * covers.length)];
              kid.mode = "hide";
              kid.tx = cover.x;
              kid.tz = cover.z;
              kid.wait = 0.8 + Math.random() * 1.1;
            } else pickRoam(kid);
          }
        }
        if (kid.mode === "hide" && Math.hypot(kid.tx - kid.x, kid.tz - kid.z) < 0.4) {
          kid.wait -= dt;
          if (kid.wait <= 0) {
            kid.mode = "peek";
            kid.wait = 0.65;
            kid.tx = kid.x + (kid.x >= x ? 1.3 : -1.3);
            kid.tz = kid.z + 0.8;
          }
        }
        if (kid.mode === "peek") {
          kid.wait -= dt;
          if (kid.wait <= 0) pickRoam(kid);
        }
        let wx = 0;
        let wz = 0;
        const pace = dist < 2.15 ? 6.6 : kid.mode === "flee" ? 5.3 : 3.5;
        if (kid.mode === "flee") {
          wx = dx / dist + Math.cos(t * 1.6 + kid.phase) * 0.65;
          wz = dz / dist + Math.sin(t * 1.25 + kid.phase) * 0.65;
          const cover = covers.slice().sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z))[0];
          wx += (cover.x - kid.x) * 0.18;
          wz += (cover.z - kid.z) * 0.18;
          if (dist < 1.7) {
            kid.dodge = 0.28;
            const juke = Math.sin(kid.phase * 3 + t * 2.4) >= 0 ? 1 : -1;
            wx += (-dz / dist) * 1.4 * juke;
            wz += (dx / dist) * 1.4 * juke;
          }
        } else {
          const tx = kid.tx - kid.x;
          const tz = kid.tz - kid.z;
          const td = Math.hypot(tx, tz) || 1;
          if (td > 0.3) {
            wx = tx / td;
            wz = tz / td;
          }
        }
        for (const other of kids) {
          if (other === kid || other.bench) continue;
          const ox = kid.x - other.x;
          const oz = kid.z - other.z;
          const od = Math.hypot(ox, oz) || 0.001;
          if (od < 1.35) {
            wx += (ox / od) * 1.4;
            wz += (oz / od) * 1.4;
          }
        }
        const wish = Math.hypot(wx, wz);
        const rate = 1 - Math.exp(-dt * 6);
        kid.vx += ((wish > 0.05 ? (wx / wish) * pace : 0) - kid.vx) * rate;
        kid.vz += ((wish > 0.05 ? (wz / wish) * pace : 0) - kid.vz) * rate;
        const pushed = separate(kid.x + kid.vx * dt, kid.z + kid.vz * dt, 0.42, [
          { x, z, r: 0.55 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.42 },
          ...kids.filter((other) => other !== kid && !other.bench).map((other) => ({ x: other.x, z: other.z, r: 0.42 })),
        ]);
        const slid = slide(pushed.x, pushed.z, 0.38, solids, yard);
        kid.x = slid.x;
        kid.z = slid.z;
        kid.dodge = Math.max(0, kid.dodge - dt);
        kid.hop = Math.max(0, kid.hop - dt);
        const hopY = kid.hop > 0 ? Math.sin(((0.38 - kid.hop) / 0.38) * Math.PI) * 0.42 : 0;
        kid.who.root.position.set(kid.x, hopY, kid.z);
        kid.who.setPose(kid.hop > 0.05 ? "cheer" : kid.dodge > 0 ? "dodge" : wish > 0.05 ? "run" : "idle");
        kid.who.update(dt, stage.camera);
      }
      if (input.pickId) {
        const kid = kids.find((item) => item.id === input.pickId);
        if (kid) goal = { x: kid.x, z: kid.z };
      }
      const stepped = steer(body, dt, input, goal, chase.yaw, 6.6, 0.42, solids, yard);
      goal = stepped.goal;
      const apart = separate(body.x, body.z, 0.42, kids.filter((kid) => !kid.bench).map((kid) => ({ x: kid.x, z: kid.z, r: 0.42 })));
      const held = slide(apart.x, apart.z, 0.42, solids, yard);
      body.x = held.x;
      body.z = held.z;
      x = body.x;
      z = body.z;
      alien.root.position.set(x, 0, z);
      alien.setPose(stepped.moving ? "run" : "idle");
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, t);
      settle(zoey.root, 0.36, solids, yard);
      zoey.update(dt, stage.camera);
      if (!host.busy()) {
        for (const kid of kids) {
          if (kid.id && Math.hypot(kid.x - x, kid.z - z) < 0.92) {
            tagKid(kid);
            break;
          }
        }
      }
      chase.follow(stage, body, dt, 40);
    },
    probe() {
      return { kind: "tag", x, y: 0, z, targets: kids.map((kid) => ({ id: kid.id, x: kid.x, y: 1, z: kid.z })) };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const kid of kids) kid.who.root.removeFromParent();
    },
  };
}

function simon(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildStreet();
  stage.world.add(place);
  stage.setSky(0xffb38a, 0xffe1b5, 0x8ecae6);
  stage.setFog(0xffe1c4, 12, 34);
  const alien = createActor("alien");
  let x = 0;
  let z = 1.2;
  let goal: { x: number; z: number } | null = null;
  const solids = collectBlocks(place);
  const body = createMover(0, 1.2);
  const chase = createChase(0, 1.2, 7.4, 3.4);
  const street: Bounds = { minX: -4.15, maxX: 4.15, minZ: -20, maxZ: 2.6 };
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.75, 0, 0.35);
  stage.world.add(zoey.root);
  const caller = createActor("sam");
  caller.root.position.set(2.4, 0, -1.6);
  stage.world.add(caller.root);
  const crowd = [createActor("amy"), createActor("ben"), createActor("mia")];
  crowd[0].root.position.set(-2.4, 0, -0.2);
  crowd[1].root.position.set(-2.7, 0, -2.3);
  crowd[2].root.position.set(2.8, 0, -3.4);
  for (const kid of crowd) stage.world.add(kid.root);
  const shirts = [caller, ...crowd];
  let wait = 0.7;
  let windowLeft = 0;
  let called: string | null = null;
  let moved = false;
  let ox = x;
  let oz = z;

  function resolve(): void {
    const q = host.question();
    const id = called || q.target;
    const match = isCorrectChoice(q, id);
    const stepped = moved || Math.hypot(x - ox, z - oz) > 0.35;
    called = null;
    windowLeft = 0;
    wait = Math.max(0.7, 1.15 - host.heat() * 0.08);
    caller.setPose("idle");
    if (match && stepped) {
      stage.punch();
      confetti(stage.fx, x, 1.4, z, 18);
      host.correct();
    } else if (!match && !stepped) {
      juice.tap();
      alien.setPose("cheer");
      host.correct();
    } else host.wrong(id);
  }

  return {
    retarget() {
      wait = 0.55;
      windowLeft = 0;
      called = null;
      const choices = host.question().choices;
      shirts.forEach((kid, i) => kid.setBadge(choices[i]?.label ?? null));
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input) {
      const beforeX = x;
      const beforeZ = z;
      const stepped = steer(body, dt, input, goal, chase.yaw, 5.6, 0.4, solids, street);
      goal = stepped.goal;
      const apart = separate(body.x, body.z, 0.4, [caller, ...crowd].map((kid) => ({ x: kid.root.position.x, z: kid.root.position.z, r: 0.42 })));
      const held = slide(apart.x, apart.z, 0.4, solids, street);
      body.x = held.x;
      body.z = held.z;
      x = body.x;
      z = body.z;
      const stepping = stepped.moving || Math.hypot(x - beforeX, z - beforeZ) > 0.01;
      alien.root.position.set(x, 0, z);
      alien.setPose(stepping ? "run" : called ? "talk" : "idle");
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, performance.now() / 1000);
      settle(zoey.root, 0.34, solids, street);
      zoey.update(dt, stage.camera);
      caller.root.position.x = 2.4 + Math.sin(performance.now() / 700) * 0.55;
      caller.update(dt, stage.camera);
      crowd.forEach((kid, i) => {
        kid.root.position.x += Math.sin(performance.now() / 900 + i) * 0.004;
        kid.update(dt, stage.camera);
      });
      if (host.busy()) {
        chase.follow(stage, body, dt, 40);
        return;
      }
      if (windowLeft > 0) {
        if (Math.hypot(x - ox, z - oz) > 0.35) moved = true;
        windowLeft -= dt;
        if (windowLeft <= 0) resolve();
      } else {
        wait -= dt;
        if (wait <= 0) {
          const q = host.question();
          const roll = Math.random();
          const choice = roll < 0.62 ? q.choices.find((item) => isCorrectChoice(q, item.id)) || q.choices[0] : q.choices[Math.floor(Math.random() * q.choices.length)];
          called = choice.id;
          caller.setPose("talk");
          moved = false;
          ox = x;
          oz = z;
          windowLeft = Math.max(2.05, 2.7 - host.heat() * 0.12);
          host.hear(choice.assetId);
        }
      }
      chase.follow(stage, body, dt, 40);
    },
    probe() {
      return { kind: "simon", x, y: 0, z, called, targets: called ? [{ id: called, x, y: 1, z }] : [] };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      caller.root.removeFromParent();
      for (const kid of crowd) kid.root.removeFromParent();
    },
  };
}
