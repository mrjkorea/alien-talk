import * as THREE from "three";
import { isCorrectChoice, type Question } from "../curriculum/questions";
import { createActor, KIDS, makeBadge, type Actor, type Who } from "../render/cast";
import { confetti, dust } from "../render/fx";
import type { Juice } from "../render/juice";
import { buildChalk, buildForest, buildGym, buildPlayground, buildStreet, bush, chalkSquare } from "../render/places";
import type { Stage } from "../render/stage";
import type { GameId } from "./world";

export interface FeelInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  act: boolean;
  actPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  move: { x: number; z: number } | null;
  pickId: string | null;
}

export interface Probe {
  kind: string;
  x: number;
  y: number;
  z: number;
  targets: { id: string; x: number; y: number; z: number }[];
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
  probe(): Probe;
  destroy(): void;
}

const aim = new THREE.Vector3();
const look = new THREE.Vector3();

function cam(stage: Stage, px: number, py: number, pz: number, lx: number, ly: number, lz: number, fov = 44): void {
  aim.set(px, py, pz);
  look.set(lx, ly, lz);
  stage.aim({ pos: aim, look, fov });
}

export function createRound(game: GameId, host: RoundHost): Round {
  if (game === "dodgeball") return dodgeball(host);
  if (game === "tag") return tag(host);
  if (game === "simon") return simon(host);
  if (game === "hide") return hide(host);
  return hop(host);
}

function dodgeball(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildGym();
  stage.world.add(place);
  stage.setSky(0x8ecae6, 0xfff1d0, 0xf6d7a8);
  stage.setFog(0xf6e2c4, 16, 32);
  const alien = createActor("alien");
  alien.root.position.set(0, 0, 0.4);
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.15, 0, 0.2);
  stage.world.add(zoey.root);
  const amy = createActor("amy");
  amy.root.position.set(-3.15, 0.34, 0.05);
  amy.setPose("cheer");
  stage.world.add(amy.root);
  const ben = createActor("ben");
  ben.root.position.set(3.15, 0.34, 0.05);
  ben.setPose("cheer");
  stage.world.add(ben.root);
  let x = 0;
  let y = 0;
  let vy = 0;
  let goal: number | null = null;
  const balls: { id: string; mesh: THREE.Group; x: number; y: number; z: number; vy: number; speed: number }[] = [];
  let spawn = 0.2;

  function launch(id: string, high: boolean): void {
    const group = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshStandardMaterial({ color: id === host.question().target ? 0xffd166 : 0xf07167, roughness: 0.45 }),
    );
    group.add(sphere);
    const badge = makeBadge(id === "beep" ? "beep" : id, 0.62);
    badge.position.set(0, 0, 0.36);
    group.add(badge);
    group.userData.pick = id;
    const bx = (Math.random() - 0.5) * 7;
    group.position.set(bx, high ? 2.2 : 1.05, -8);
    stage.world.add(group);
    balls.push({ id, mesh: group, x: bx, y: high ? 2.2 : 1.05, z: -8, vy: high ? 0.4 : 0, speed: 4.4 + host.heat() * 1.15 });
  }

  function catchBall(ball: (typeof balls)[number]): void {
    const q = host.question();
    confetti(stage.fx, ball.x, ball.y, ball.z, 26);
    stage.kick(0.55);
    stage.punch();
    juice.whoosh();
    alien.setPose("catch");
    alien.kick(-0.18);
    ball.mesh.removeFromParent();
    balls.splice(balls.indexOf(ball), 1);
    if (isCorrectChoice(q, ball.id)) host.correct();
    else host.wrong(ball.id);
  }

  return {
    retarget() {
      for (const ball of balls) ball.mesh.removeFromParent();
      balls.length = 0;
      spawn = 0.15;
      const q = host.question();
      alien.setBadge(q.target);
    },
    celebrate() {
      alien.setPose("cheer");
      alien.kick(0.2);
    },
    update(dt, input) {
      const speed = 7.2;
      if (input.left) x -= speed * dt;
      if (input.right) x += speed * dt;
      if (input.move) goal = input.move.x;
      if (input.pickId) {
        const ball = balls.find((item) => item.id === input.pickId);
        if (ball) goal = ball.x;
      }
      if (goal != null) {
        x += Math.sign(goal - x) * Math.min(Math.abs(goal - x), speed * dt);
        if (Math.abs(goal - x) < 0.08) goal = null;
      }
      x = Math.max(-6.2, Math.min(6.2, x));
      const grounded = y <= 0.001;
      if ((input.actPressed || input.up) && grounded) {
        vy = 7.2;
        alien.setPose("jump");
        juice.whoosh();
      }
      vy -= 16 * dt;
      y += vy * dt;
      if (y <= 0) {
        if (!grounded) {
          juice.land();
          dust(stage.fx, x, 0.1, 0.4, 8);
          alien.kick(-0.16);
        }
        y = 0;
        vy = 0;
      }
      const moving = Math.abs(goal != null ? 1 : 0) > 0 || input.left || input.right;
      if (y > 0.15) alien.setPose("jump");
      else if (!host.busy()) alien.setPose(moving ? "run" : "idle");
      alien.root.position.set(x, y, 0.4);
      alien.update(dt, stage.camera);
      zoey.update(dt, stage.camera);
      amy.update(dt, stage.camera);
      ben.update(dt, stage.camera);
      spawn -= dt;
      if (!host.busy() && balls.length < 4 && spawn <= 0) {
        const q = host.question();
        const have = balls.some((ball) => isCorrectChoice(q, ball.id));
        const id = !have ? q.target : q.choices[Math.floor(Math.random() * q.choices.length)].id;
        launch(id, host.heat() > 0 && Math.random() < 0.45);
        spawn = Math.max(0.7, 1.45 - host.heat() * 0.18);
      }
      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        ball.z += ball.speed * dt;
        ball.vy -= 7 * dt;
        ball.y += ball.vy * dt;
        if (ball.y < 0.4) {
          ball.y = 0.4;
          ball.vy = Math.abs(ball.vy) * 0.55;
        }
        ball.mesh.position.set(ball.x, ball.y, ball.z);
        ball.mesh.rotation.x += dt * 3;
        const close = Math.hypot(ball.x - x, ball.z - 0.4) < 0.62 && Math.abs(ball.y - (1.05 + y)) < 0.7 && ball.z > -0.8;
        const clicked = input.pickId === ball.id && ball.z > -3.2;
        if (!host.busy() && (close || clicked)) catchBall(ball);
        else if (ball.z > 3) {
          ball.mesh.removeFromParent();
          balls.splice(i, 1);
        }
      }
      cam(stage, x * 0.42, 1.72, 5.7, x * 0.5, 0.98, -0.15, 40);
    },
    probe() {
      return { kind: "dodgeball", x, y, z: 0.4, targets: balls.map((ball) => ({ id: ball.id, x: ball.x, y: ball.y, z: ball.z })) };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      amy.root.removeFromParent();
      ben.root.removeFromParent();
      for (const ball of balls) ball.mesh.removeFromParent();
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
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.85, 0, 0.15);
  stage.world.add(zoey.root);
  const kids: { id: string; who: Actor; x: number; z: number; phase: number }[] = [];

  function layout(): void {
    for (const kid of kids) kid.who.root.removeFromParent();
    kids.length = 0;
    const q = host.question();
    q.choices.forEach((choice, i) => {
      const who = createActor(KIDS[i % KIDS.length] as Who);
      who.setBadge(choice.id);
      const kx = -3.2 + i * 2.2;
      const kz = -1.2 - (i % 2) * 1.4;
      who.root.position.set(kx, 0, kz);
      stage.world.add(who.root);
      kids.push({ id: choice.id, who, x: kx, z: kz, phase: i });
    });
    alien.setBadge(q.target);
  }

  function tagKid(kid: (typeof kids)[number]): void {
    confetti(stage.fx, kid.x, 1.2, kid.z, 24);
    stage.kick(0.45);
    stage.punch();
    juice.whoosh();
    alien.setPose("catch");
    if (isCorrectChoice(host.question(), kid.id)) host.correct();
    else host.wrong(kid.id);
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input, t) {
      const pace = 2.2 + host.heat() * 0.7;
      for (const kid of kids) {
        kid.x += Math.sin(t * 1.3 + kid.phase) * pace * dt;
        kid.z += Math.cos(t * 0.9 + kid.phase * 1.7) * pace * 0.45 * dt;
        kid.x = Math.max(-5, Math.min(5, kid.x));
        kid.z = Math.max(-4.2, Math.min(0.4, kid.z));
        kid.who.root.position.set(kid.x, 0, kid.z);
        kid.who.setPose("run");
        kid.who.update(dt, stage.camera);
      }
      const speed = 6.4;
      if (input.left) x -= speed * dt;
      if (input.right) x += speed * dt;
      if (input.up) z -= speed * dt;
      if (input.down) z += speed * dt;
      if (input.move) goal = { ...input.move };
      if (input.pickId) {
        const kid = kids.find((item) => item.id === input.pickId);
        if (kid) goal = { x: kid.x, z: kid.z };
      }
      if (goal) {
        const dx = goal.x - x;
        const dz = goal.z - z;
        const dist = Math.hypot(dx, dz) || 1;
        x += (dx / dist) * Math.min(dist, speed * dt);
        z += (dz / dist) * Math.min(dist, speed * dt);
        if (dist < 0.15) goal = null;
      }
      x = Math.max(-6, Math.min(6, x));
      z = Math.max(-1, Math.min(4, z));
      alien.root.position.set(x, Math.abs(Math.sin(t * 12)) * 0.05, z);
      alien.setPose(input.left || input.right || input.up || input.down || goal ? "run" : "idle");
      alien.update(dt, stage.camera);
      zoey.update(dt, stage.camera);
      if (!host.busy()) {
        for (const kid of kids) {
          if (Math.hypot(kid.x - x, kid.z - z) < 1.15) {
            tagKid(kid);
            break;
          }
        }
      }
      cam(stage, x * 0.55, 1.7, z + 4.5, x, 1.05, z - 0.6, 40);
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
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.75, 0, 0.35);
  stage.world.add(zoey.root);
  const caller = createActor("sam");
  caller.root.position.set(2.4, 0, -1.6);
  stage.world.add(caller.root);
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
      alien.setBadge(host.question().target);
      caller.setBadge(null);
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input) {
      const beforeX = x;
      const beforeZ = z;
      const speed = 4.6;
      if (input.left) x -= speed * dt;
      if (input.right) x += speed * dt;
      if (input.up) z -= speed * dt;
      if (input.down) z += speed * dt;
      if (input.move) {
        x += Math.sign(input.move.x - x) * Math.min(Math.abs(input.move.x - x), speed * dt);
        z += Math.sign(input.move.z - z) * Math.min(Math.abs(input.move.z - z), speed * dt);
      }
      x = Math.max(-3.2, Math.min(3.2, x));
      z = Math.max(-0.4, Math.min(2.6, z));
      const stepping = Math.hypot(x - beforeX, z - beforeZ) > 0.01;
      alien.root.position.set(x, 0, z);
      alien.setPose(stepping ? "run" : called ? "talk" : "idle");
      alien.update(dt, stage.camera);
      zoey.update(dt, stage.camera);
      caller.update(dt, stage.camera);
      if (stepping) juice.step();
      if (host.busy()) {
        cam(stage, x, 1.5, z + 4.3, x, 1.05, z - 1.2, 40);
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
          caller.setBadge(choice.id);
          caller.setPose("talk");
          moved = false;
          ox = x;
          oz = z;
          windowLeft = Math.max(2.05, 2.7 - host.heat() * 0.12);
          host.hear(choice.assetId);
        }
      }
      cam(stage, x * 0.55, 1.55, z + 4.15, x, 1.05, z - 2.2, 40);
    },
    probe() {
      return { kind: "simon", x, y: 0, z, called, targets: called ? [{ id: called, x, y: 1, z }] : [] };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      caller.root.removeFromParent();
    },
  };
}

function hide(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildForest();
  stage.world.add(place);
  stage.setSky(0x8ecae6, 0xc7f0c2, 0xfff3d0);
  stage.setFog(0xcbe8c4, 10, 26);
  const alien = createActor("alien");
  let x = 0;
  let z = 3;
  let goal: { x: number; z: number } | null = null;
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.6, 0, 3.6);
  stage.world.add(zoey.root);
  const spots: { id: string | null; x: number; z: number; group: THREE.Group; who: Actor | null }[] = [];

  function layout(): void {
    for (const spot of spots) {
      spot.group.removeFromParent();
      spot.who?.root.removeFromParent();
    }
    spots.length = 0;
    const q = host.question();
    const seats = [
      [-3.2, -1.2],
      [2.4, -2.2],
      [-1.2, -4.2],
      [3.6, -5.2],
      [0.2, -7],
    ];
    q.choices.forEach((choice, i) => {
      const [sx, sz] = seats[i % seats.length];
      const group = bush();
      group.position.set(sx, 0, sz);
      group.traverse((obj) => {
        obj.userData.pick = choice.id;
      });
      stage.world.add(group);
      const who = createActor(KIDS[i % KIDS.length] as Who);
      who.setPose("hide");
      who.setBadge(choice.id);
      who.root.position.set(sx, 0.15, sz - 0.15);
      stage.world.add(who.root);
      spots.push({ id: choice.id, x: sx, z: sz, group, who });
    });
    alien.setBadge(q.target);
  }

  function found(spot: (typeof spots)[number]): void {
    if (!spot.id || host.busy()) return;
    confetti(stage.fx, spot.x, 1.3, spot.z, 22);
    stage.kick(0.4);
    juice.whoosh();
    spot.who?.setPose("cheer");
    if (isCorrectChoice(host.question(), spot.id)) host.correct();
    else host.wrong(spot.id);
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input) {
      const speed = 5.6;
      if (input.left) x -= speed * dt;
      if (input.right) x += speed * dt;
      if (input.up) z -= speed * dt;
      if (input.down) z += speed * dt;
      if (input.move) goal = { ...input.move };
      if (input.pickId) {
        const spot = spots.find((item) => item.id === input.pickId);
        if (spot && !host.busy()) {
          goal = { x: spot.x, z: spot.z + 1.1 };
          if (Math.hypot(spot.x - x, spot.z - z) < 3.2) found(spot);
        }
      }
      if (goal) {
        const dx = goal.x - x;
        const dz = goal.z - z;
        const dist = Math.hypot(dx, dz) || 1;
        x += (dx / dist) * Math.min(dist, speed * dt);
        z += (dz / dist) * Math.min(dist, speed * dt);
        if (dist < 0.2) goal = null;
      }
      alien.root.position.set(x, 0, z);
      alien.setPose(goal || input.left || input.right || input.up || input.down ? "run" : "idle");
      alien.update(dt, stage.camera);
      zoey.update(dt, stage.camera);
      for (const spot of spots) {
        spot.group.scale.setScalar(1 + Math.sin(performance.now() / 280 + spot.x) * 0.03);
        spot.who?.update(dt, stage.camera);
        if (!host.busy() && spot.id && Math.hypot(spot.x - x, spot.z - z) < 1.25) found(spot);
      }
      cam(stage, x * 0.35, 1.85, z + 4.15, x, 0.95, z - 1.4, 42);
    },
    probe() {
      return { kind: "hide", x, y: 0, z, targets: spots.filter((spot) => spot.id).map((spot) => ({ id: spot.id as string, x: spot.x, y: 1, z: spot.z })) };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const spot of spots) {
        spot.group.removeFromParent();
        spot.who?.root.removeFromParent();
      }
    },
  };
}

function hop(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildChalk();
  stage.world.add(place);
  stage.setSky(0x9ad7ff, 0xfff6d8, 0xc7f0c2);
  stage.setFog(0xe7f6df, 14, 28);
  const alien = createActor("alien");
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.6, 0, 2.2);
  stage.world.add(zoey.root);
  let row = 0;
  let lane = 0;
  let x = 0;
  let z = 1.6;
  let hopping = false;
  let dead = false;
  const squares: { row: number; lane: number; id: string; mesh: THREE.Group }[] = [];

  function layout(): void {
    for (const square of squares) square.mesh.removeFromParent();
    squares.length = 0;
    row = 0;
    lane = 0;
    hopping = false;
    const q = host.question();
    const lanes = q.choices.length;
    for (let r = 0; r < 3; r++) {
      q.choices.forEach((choice, i) => {
        const mesh = new THREE.Group();
        const slab = chalkSquare(lanes > 3 ? 1.35 : 1.6);
        mesh.add(slab);
        const badge = makeBadge(choice.id, 0.5);
        badge.position.y = 0.32;
        mesh.add(badge);
        const px = (i - (lanes - 1) / 2) * (lanes > 3 ? 1.6 : 1.9);
        const pz = -1.55 - r * 2.35;
        mesh.position.set(px, 0, pz);
        mesh.traverse((obj) => {
          obj.userData.pick = `${r}:${choice.id}`;
        });
        stage.world.add(mesh);
        squares.push({ row: r, lane: i, id: choice.id, mesh });
      });
    }
    const first = squares.find((square) => square.row === 0 && square.lane === 0);
    x = first ? first.mesh.position.x : 0;
    z = 1.5;
    alien.root.position.set(x, 0, z);
    alien.setBadge(q.target);
  }

  function jumpTo(nextLane: number, id: string): void {
    if (hopping || host.busy()) return;
    lane = nextLane;
    const square = squares.find((item) => item.row === row && item.lane === lane);
    if (!square) return;
    hopping = true;
    const fromX = x;
    const fromZ = z;
    const toX = square.mesh.position.x;
    const toZ = square.mesh.position.z;
    const started = performance.now();
    const step = () => {
      if (dead) return;
      const k = Math.min(1, (performance.now() - started) / 320);
      const arc = Math.sin(k * Math.PI) * 0.85;
      x = fromX + (toX - fromX) * k;
      z = fromZ + (toZ - fromZ) * k;
      alien.root.position.set(x, arc, z);
      alien.setPose("jump");
      if (k < 1) requestAnimationFrame(step);
      else {
        hopping = false;
        alien.root.position.y = 0;
        alien.kick(-0.2);
        juice.land();
        dust(stage.fx, x, 0.1, z, 10);
        if (host.busy()) return;
        if (isCorrectChoice(host.question(), id)) {
          confetti(stage.fx, x, 1.2, z, 16);
          stage.punch();
          row += 1;
          if (row >= 3) host.correct();
        } else host.wrong(id);
      }
    };
    juice.whoosh();
    requestAnimationFrame(step);
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      alien.setPose("cheer");
      alien.kick(0.25);
    },
    update(dt, input) {
      const q = host.question();
      const lanes = q.choices.length;
      if (!hopping && !host.busy()) {
        if (input.leftPressed) lane = Math.max(0, lane - 1);
        if (input.rightPressed) lane = Math.min(lanes - 1, lane + 1);
        if (input.pickId) {
          const [rowText, id] = input.pickId.split(":");
          const pickedRow = Number(rowText);
          const index = q.choices.findIndex((choice) => choice.id === id);
          if (pickedRow === row && index >= 0) jumpTo(index, id);
        } else if (input.actPressed || input.up) {
          const id = q.choices[lane]?.id;
          if (id) jumpTo(lane, id);
        }
      }
      for (const square of squares) {
        const badge = square.mesh.children.find((child) => child.name === "badge");
        if (badge) badge.visible = square.row === row;
      }
      if (!hopping) {
        const mark = squares.find((item) => item.row === Math.max(0, row - 1) && item.lane === lane) || squares.find((item) => item.row === 0 && item.lane === lane);
        if (row === 0 && mark) x += (mark.mesh.position.x - x) * Math.min(1, dt * 8);
        alien.root.position.set(x, alien.root.position.y, row === 0 ? 1.5 : z);
        alien.setPose("idle");
      }
      alien.update(dt, stage.camera);
      zoey.update(dt, stage.camera);
      cam(stage, x * 0.2, 2.15, (row === 0 ? 1.5 : z) + 4.3, x, 0.7, (row === 0 ? 1.5 : z) - 2.4, 42);
    },
    probe() {
      return {
        kind: "hopscotch",
        x,
        y: alien.root.position.y,
        z,
        row,
        lane,
        targets: squares.filter((square) => square.row === row).map((square) => ({ id: square.id, x: square.mesh.position.x, y: 0.4, z: square.mesh.position.z })),
      };
    },
    destroy() {
      dead = true;
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const square of squares) square.mesh.removeFromParent();
    },
  };
}
