import * as THREE from "three";
import { isCorrectChoice } from "../curriculum/questions";
import { createActor, KIDS, makeBadge, type Actor, type Who } from "../render/cast";
import { confetti } from "../render/fx";
import { buildCourtSide, CHALK, chalkSquareTex, decal, homeTex, ringTex } from "../render/scenery";
import type { Probe, Round, RoundHost } from "./rounds";

type SqState = "fresh" | "tried" | "done" | "faded";

interface Sq {
  id: string;
  lane: number;
  x: number;
  z: number;
  size: number;
  group: THREE.Group;
  plane: THREE.Mesh;
  badge: THREE.Mesh;
  state: SqState;
  grow: number;
  shake: number;
  puffed: boolean;
}

interface Row {
  index: number;
  z: number;
  color: string;
  squares: Sq[];
}

interface Hop {
  fx: number;
  fz: number;
  tx: number;
  tz: number;
  t: number;
  dur: number;
  h: number;
  crouch: number;
  then: () => void;
}

const START_Z = 2.6;
const GAP = 2.05;
const FINAL = 4;

function rowZ(index: number): number {
  return START_Z - (index + 1) * GAP;
}

function hex(color: string): number {
  return new THREE.Color(color).getHex();
}

export function hopRound(host: RoundHost): Round {
  const { stage, juice } = host;
  const court = buildCourtSide();
  stage.world.add(court.group);
  stage.setSky(0x3d9cff, 0xbfe6ff, 0xfff4d6);
  stage.setFog(0xdff1ff, 22, 60);

  const alien = createActor("alien");
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  stage.world.add(zoey.root);
  const kids = KIDS.map((who, i) => {
    const actor = createActor(who as Who);
    stage.world.add(actor.root);
    const side = i < 2 ? 1 : -1;
    const ox = side * (3.1 + (i % 2) * 1.05);
    const oz = -0.4 - (i % 2) * 0.9;
    actor.root.position.set(ox, 0, START_Z + oz);
    return { actor, ox, oz, x: ox, z: START_Z + oz, cheer: 0 };
  });

  const home = decal(homeTex(), 4.2, 4.2);
  stage.world.add(home);
  const ring = decal(ringTex(), 1.6, 1.6);
  (ring.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0xffffff);
  (ring.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.9;
  stage.world.add(ring);
  const ghosts: THREE.Mesh[] = [];

  const rows: Row[] = [];
  let rowIndex = 0;
  let lane = 0;
  let base = { x: 0, z: START_Z };
  let ax = 0;
  let ay = 0;
  let az = START_Z;
  let hop: Hop | null = null;
  let wobble = 0;
  let back: (() => void) | null = null;
  let celebrateT = 0;
  let finale = false;
  let finaleT = -1;
  let clock = 0;
  let upPrev = false;
  let zx = -1.3;
  let zz = START_Z + 0.4;
  let zoeyHop = 0;
  let homeZ = rowZ(FINAL) - 0.9;

  function laneX(i: number, n: number): number {
    const spacing = n > 3 ? 1.38 : 1.62;
    return (i - (n - 1) / 2) * spacing;
  }

  function dropRow(row: Row): void {
    for (const sq of row.squares) sq.group.removeFromParent();
    row.squares.length = 0;
  }

  function buildGhosts(n: number): void {
    for (const g of ghosts) g.removeFromParent();
    ghosts.length = 0;
    const last = Math.max(FINAL, rowIndex + 1);
    for (let r = rowIndex + 1; r < last; r++) {
      for (let i = 0; i < n; i++) {
        const g = decal(ringTex(), n > 3 ? 1.15 : 1.35, n > 3 ? 1.15 : 1.35);
        (g.material as THREE.MeshStandardMaterial).opacity = 0.32;
        g.position.set(laneX(i, n), 0.01, rowZ(r));
        stage.world.add(g);
        ghosts.push(g);
      }
    }
    homeZ = rowZ(last) + 0.2;
    home.position.set(0, 0.011, homeZ - 1.2);
  }

  function buildRow(): void {
    const q = host.question();
    const n = q.choices.length;
    let row = rows[rowIndex];
    if (row) dropRow(row);
    else {
      row = { index: rowIndex, z: rowZ(rowIndex), color: CHALK[rowIndex % CHALK.length], squares: [] };
      rows[rowIndex] = row;
    }
    const size = n > 3 ? 1.2 : 1.42;
    q.choices.forEach((choice, i) => {
      const group = new THREE.Group();
      const color = CHALK[(rowIndex + i) % CHALK.length];
      const plane = decal(chalkSquareTex(choice.id, color, "fresh"), size, size);
      plane.raycast = THREE.Mesh.prototype.raycast;
      plane.position.y = 0.012;
      group.add(plane);
      const badge = makeBadge(choice.id, 0.5);
      badge.position.y = 0.55;
      group.add(badge);
      const sx = laneX(i, n);
      group.position.set(sx, 0, row.z);
      group.scale.setScalar(0.01);
      const tag = `hop:${rowIndex}:${i}`;
      group.traverse((obj) => {
        obj.userData.pick = tag;
      });
      stage.world.add(group);
      row.squares.push({ id: choice.id, lane: i, x: sx, z: row.z, size, group, plane, badge, state: "fresh", grow: -0.12 * i - 0.05, shake: 0, puffed: false });
    });
    lane = Math.max(0, Math.min(n - 1, row.squares.reduce((best, sq, i) => (Math.abs(sq.x - base.x) < Math.abs(row.squares[best].x - base.x) ? i : best), 0)));
    buildGhosts(n);
    alien.setBadge(null);
    juice.tap();
  }

  function startHop(tx: number, tz: number, h: number, dur: number, then: () => void): void {
    hop = { fx: ax, fz: az, tx, tz, t: 0, dur, h, crouch: 0.09, then };
    alien.kick(-0.28);
  }

  function chalkBurst(px: number, pz: number, color: string, n: number): void {
    stage.fx.burst(px, 0.15, pz, n, { colors: [hex(color), 0xffffff, hex(color)], speed: 3.4, up: 3.6, life: 0.9, size: 0.32, g: 5, spread: 0.9 });
  }

  function puff(px: number, pz: number, n = 12): void {
    stage.fx.burst(px, 0.08, pz, n, { color: 0xf3f4f6, speed: 2.2, up: 0.9, life: 0.55, size: 0.36, g: 0.8, spread: 0.6 });
  }

  function sparkle(px: number, py: number, pz: number, n: number): void {
    stage.fx.burst(px, py, pz, n, { colors: [0xffffff, 0xfff3b0, 0xbde0fe], speed: 1.6, up: 2.6, life: 0.8, size: 0.2, g: -0.6, spread: 0.8, force: true });
  }

  function tryHop(index: number): void {
    const row = rows[rowIndex];
    if (!row || hop || back || wobble > 0 || finale || host.busy()) return;
    const sq = row.squares[index];
    if (!sq) return;
    lane = index;
    juice.whoosh();
    startHop(sq.x, sq.z, 0.95, 0.5, () => land(sq));
  }

  function land(sq: Sq): void {
    alien.kick(-0.42);
    puff(sq.x, sq.z, 14);
    juice.land();
    stage.kick(0.18);
    if (host.busy()) {
      back = () => {};
      return;
    }
    const row = rows[rowIndex];
    if (isCorrectChoice(host.question(), sq.id)) {
      sq.state = "done";
      (sq.plane.material as THREE.MeshStandardMaterial).map = chalkSquareTex(sq.id, row.color, "done");
      (sq.plane.material as THREE.MeshStandardMaterial).needsUpdate = true;
      sq.shake = 1;
      for (const other of row.squares) if (other !== sq) other.state = "faded";
      chalkBurst(sq.x, sq.z, row.color, 34);
      sparkle(sq.x, 1.2, sq.z, 16);
      juice.tap();
      stage.punch();
      base = { x: sq.x, z: sq.z };
      rowIndex += 1;
      host.correct();
    } else {
      sq.state = "tried";
      (sq.plane.material as THREE.MeshStandardMaterial).map = chalkSquareTex(sq.id, row.color, "tried");
      (sq.plane.material as THREE.MeshStandardMaterial).needsUpdate = true;
      sq.shake = 1.4;
      wobble = 0.7;
      host.wrong(sq.id);
      back = () => {
        startHop(base.x, base.z, 0.55, 0.42, () => {
          alien.kick(-0.25);
          puff(base.x, base.z, 8);
          juice.land();
          back = null;
        });
      };
    }
  }

  function screen(px: number, py: number, pz: number): { sx: number; sy: number } {
    const v = new THREE.Vector3(px, py, pz).project(stage.camera);
    return { sx: ((v.x + 1) / 2) * window.innerWidth, sy: ((1 - v.y) / 2) * window.innerHeight };
  }

  return {
    retarget() {
      buildRow();
    },
    celebrate() {
      celebrateT = 0.9;
      zoeyHop = 1.1;
      for (const kid of kids) kid.cheer = 1.2;
      alien.kick(0.3);
      if (rowIndex >= FINAL) {
        finale = true;
        finaleT = 0.05;
        juice.cheer();
        confetti(stage.fx, ax, 2.2, az - 0.6, 40);
        for (const kid of kids) kid.cheer = 3;
        zoeyHop = 3;
      }
    },
    update(rawDt, input) {
      clock += rawDt;
      const dt = rawDt;
      court.tick(clock, dt);
      const row = rows[rowIndex];
      const busy = host.busy();

      // Choosing a square: arrows move the chalk ring, Space / Up hops, or click a square.
      if (row && !hop && !back && wobble <= 0 && !finale) {
        const n = row.squares.length;
        if (input.leftPressed) {
          lane = Math.max(0, lane - 1);
          juice.tap();
        }
        if (input.rightPressed) {
          lane = Math.min(n - 1, lane + 1);
          juice.tap();
        }
        const upEdge = input.up && !upPrev;
        if (input.pickId && input.pickId.startsWith("hop:")) {
          const [, r, l] = input.pickId.split(":");
          if (Number(r) === rowIndex) tryHop(Number(l));
        } else if (input.actPressed || upEdge) tryHop(lane);
      }
      upPrev = input.up;

      // The hop itself: crouch, launch with a stretch, arc, squash on landing.
      if (hop) {
        if (hop.crouch > 0) {
          hop.crouch -= dt;
          alien.setPose("idle");
          if (hop.crouch <= 0) {
            alien.kick(0.5);
            juice.whoosh();
            puff(ax, az, 5);
          }
        } else {
          hop.t += dt;
          const k = Math.min(1, hop.t / hop.dur);
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          ax = hop.fx + (hop.tx - hop.fx) * e;
          az = hop.fz + (hop.tz - hop.fz) * e;
          ay = Math.sin(k * Math.PI) * hop.h;
          alien.setPose("jump");
          if (k >= 1) {
            const done = hop.then;
            hop = null;
            ay = 0;
            done();
          }
        }
      } else if (wobble > 0) {
        wobble -= dt;
        ax += Math.sin(wobble * 30) * 0.035 * Math.min(1, wobble * 2);
        if (Math.random() < dt * 8) alien.kick(-0.06);
        alien.setPose("worry");
        if (wobble <= 0) {
          const go = back;
          if (go) go();
        }
      } else if (back && !hop) {
        back = null;
      }

      if (finale && finaleT >= 0) {
        finaleT -= dt;
        if (finaleT < 0) {
          juice.whoosh();
          startHop(0, homeZ - 1.1, 1.3, 0.42, () => {
            alien.kick(-0.5);
            juice.cheer();
            stage.kick(0.6);
            stage.punch();
            confetti(stage.fx, 0, 1.5, homeZ - 1.1, 60);
            sparkle(-1.2, 1.4, homeZ - 1.4, 20);
            sparkle(1.2, 1.4, homeZ - 1.4, 20);
            celebrateT = 3;
            zoeyHop = 3;
            for (const kid of kids) kid.cheer = 3;
            base = { x: 0, z: homeZ - 1.1 };
          });
        }
      }

      if (!hop && wobble <= 0) {
        if (celebrateT > 0) {
          celebrateT -= dt;
          alien.setPose("cheer");
          ay = Math.abs(Math.sin(clock * 9)) * 0.28;
        } else {
          ay = 0;
          alien.setPose(busy ? "talk" : "idle");
          // Lean toward the chosen square.
          const target = row?.squares[lane];
          const lean = target ? Math.max(-0.25, Math.min(0.25, (target.x - base.x) * 0.12)) : 0;
          ax += (base.x + lean - ax) * Math.min(1, dt * 8);
          az += (base.z - az) * Math.min(1, dt * 8);
        }
      }
      alien.root.position.set(ax, ay, az);
      alien.update(dt, stage.camera);

      // Zoey hops along beside the alien.
      const tzx = ax - 1.3;
      const tzz = az + 0.45;
      const zd = Math.hypot(tzx - zx, tzz - zz);
      const zMoving = zd > 0.25;
      if (zMoving) {
        const k = Math.min(1, (5.5 * dt) / zd);
        zx += (tzx - zx) * k;
        zz += (tzz - zz) * k;
      }
      let zy = zMoving ? Math.abs(Math.sin(clock * 12)) * 0.22 : 0;
      if (zoeyHop > 0) {
        zoeyHop -= dt;
        zy = Math.abs(Math.sin(clock * 10)) * 0.6;
        zoey.setPose("cheer");
      } else zoey.setPose(zMoving ? "run" : "idle");
      zoey.root.position.set(zx, zy, zz);
      zoey.update(dt, stage.camera);

      // The other kids walk along the side of the path and cheer.
      for (const kid of kids) {
        const tx = finale ? Math.sign(kid.ox) * (1.9 + Math.abs(kid.oz) * 1.1) : kid.ox;
        const tz = finale ? homeZ - 1.4 - Math.abs(kid.oz) * 0.6 : base.z + kid.oz;
        const d = Math.hypot(tx - kid.x, tz - kid.z);
        const walking = d > 0.3;
        if (walking) {
          const k = Math.min(1, (4 * dt) / d);
          kid.x += (tx - kid.x) * k;
          kid.z += (tz - kid.z) * k;
        }
        kid.cheer -= dt;
        kid.actor.setPose(kid.cheer > 0 ? "cheer" : walking ? "run" : "idle");
        kid.actor.root.position.set(kid.x, kid.cheer > 0 ? Math.abs(Math.sin(clock * 8 + kid.ox)) * 0.32 : 0, kid.z);
        kid.actor.update(dt, stage.camera);
      }

      // Squares: chalk draws in, badges bob, tried squares shake, faded ones dim.
      for (const r of rows) {
        if (!r) continue;
        for (const sq of r.squares) {
          sq.grow = Math.min(1, sq.grow + dt * 2.8);
          const gk = Math.max(0, sq.grow);
          if (gk > 0 && !sq.puffed) {
            sq.puffed = true;
            puff(sq.x, sq.z, 8);
            sparkle(sq.x, 0.3, sq.z, 4);
          }
          const s = gk <= 0 ? 0.01 : 1 + 2.70158 * Math.pow(gk - 1, 3) + 1.70158 * Math.pow(gk - 1, 2);
          sq.shake = Math.max(0, sq.shake - dt * 2);
          sq.group.scale.setScalar(Math.max(0.01, s) * (1 + Math.sin(clock * 30) * sq.shake * 0.05));
          sq.group.position.x = sq.x + Math.sin(clock * 40) * sq.shake * 0.05;
          const mat = sq.plane.material as THREE.MeshStandardMaterial;
          const targetOpacity = sq.state === "faded" ? 0.35 : 1;
          mat.opacity += (targetOpacity - mat.opacity) * Math.min(1, dt * 4);
          const under = Math.hypot(ax - sq.x, az - sq.z) < sq.size * 0.6;
          const live = r.index === rowIndex && sq.state !== "faded" && sq.state !== "done" && !finale && !under;
          sq.badge.visible = live;
          if (live) {
            const sel = sq.lane === lane;
            sq.badge.position.y = 0.55 + Math.sin(clock * 3 + sq.lane) * 0.06 + (sel ? 0.12 : 0);
            sq.badge.scale.setScalar(sel ? 1.2 : 0.95);
            sq.badge.quaternion.copy(stage.camera.quaternion);
            (sq.badge.material as THREE.MeshBasicMaterial).opacity = sq.state === "tried" ? 0.5 : 1;
            (sq.badge.material as THREE.MeshBasicMaterial).transparent = true;
          }
        }
      }
      const sel = row?.squares[lane];
      ring.visible = !!sel && !hop && !finale;
      if (sel) {
        const pulse = 1 + Math.sin(clock * 6) * 0.05;
        ring.position.set(sel.x, 0.02, sel.z);
        ring.scale.setScalar(((sel.size + 0.22) / 1.6) * pulse);
      }
      if (Math.random() < dt * 2.5) sparkle((Math.random() - 0.5) * 3, 0.2, homeZ - 1.2 + (Math.random() - 0.5) * 2, 2);

      // Camera: just behind and above, following the hop with a little lag.
      if (finale && celebrateT > 0) {
        stage.aim({ pos: new THREE.Vector3(ax + 0.9, 2.5, az + 4.6), look: new THREE.Vector3(ax, 1.1, az - 0.8), fov: 46 });
      } else {
        stage.aim({ pos: new THREE.Vector3(ax * 0.5, 2.85 + ay * 0.3, az + 5.8), look: new THREE.Vector3(ax * 0.6, 0.75, az - 2.5), fov: 42 });
      }
    },
    probe(): Probe {
      const row = rows[rowIndex];
      return {
        kind: "hopscotch",
        x: ax,
        y: ay,
        z: az,
        row: rowIndex,
        lane,
        targets: row ? row.squares.map((sq) => ({ id: sq.id, x: sq.x, y: 0, z: sq.z, ...screen(sq.x, 0.05, sq.z) })) : [],
      };
    },
    destroy() {
      for (const r of rows) if (r) dropRow(r);
      for (const g of ghosts) g.removeFromParent();
      court.group.removeFromParent();
      home.removeFromParent();
      ring.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const kid of kids) kid.actor.root.removeFromParent();
    },
  };
}
