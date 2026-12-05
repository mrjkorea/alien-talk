import * as THREE from "three";
import { box, lit, tex, tree } from "./places";

/**
 * Rich places for Hide and Seek (deep forest) and Hopscotch (chalk path by the court).
 * Every prop is plain geometry or a canvas texture so the soft renderer can still draw it.
 */

export interface LivePlace {
  group: THREE.Group;
  tick(t: number, dt: number): void;
}

function noRay(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.raycast = () => {};
  });
}

function rand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ───────────────────────── textures ───────────────────────── */

function forestFloor(): THREE.CanvasTexture {
  const t = tex("forest-floor", 512, 512, (g) => {
    g.fillStyle = "#4f9d48";
    g.fillRect(0, 0, 512, 512);
    const r = rand(7);
    const greens = ["#5fb050", "#468f40", "#6cbf58", "#3d8239", "#79c763"];
    for (let i = 0; i < 260; i++) {
      g.fillStyle = greens[i % greens.length];
      g.globalAlpha = 0.55;
      g.beginPath();
      g.ellipse(r() * 512, r() * 512, 8 + r() * 22, 5 + r() * 12, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    const leaf = ["#c98b3a", "#e0b04f", "#a8642a", "#d9c35a"];
    for (let i = 0; i < 70; i++) {
      g.fillStyle = leaf[i % leaf.length];
      g.beginPath();
      g.ellipse(r() * 512, r() * 512, 5, 2.5, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    const petals = ["#ffffff", "#ffe066", "#ff9ec7", "#c9b6ff"];
    for (let i = 0; i < 60; i++) {
      g.fillStyle = petals[i % petals.length];
      const x = r() * 512;
      const y = r() * 512;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.arc(x + Math.cos((k * Math.PI) / 2) * 3, y + Math.sin((k * Math.PI) / 2) * 3, 2.6, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#ffb703";
      g.beginPath();
      g.arc(x, y, 1.8, 0, Math.PI * 2);
      g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  return t;
}

function dirtPath(): THREE.CanvasTexture {
  return tex("dirt-path", 256, 1024, (g) => {
    g.clearRect(0, 0, 256, 1024);
    const r = rand(11);
    g.fillStyle = "#c9a46a";
    g.beginPath();
    g.moveTo(40, 0);
    for (let y = 0; y <= 1024; y += 32) g.lineTo(34 + Math.sin(y / 90) * 14 + r() * 6, y);
    for (let y = 1024; y >= 0; y -= 32) g.lineTo(222 + Math.sin(y / 80 + 1) * 14 - r() * 6, y);
    g.closePath();
    g.fill();
    g.fillStyle = "#b48d55";
    for (let i = 0; i < 120; i++) {
      g.beginPath();
      g.ellipse(60 + r() * 136, r() * 1024, 4 + r() * 9, 2 + r() * 5, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#e0c58f";
    for (let i = 0; i < 90; i++) {
      g.beginPath();
      g.arc(60 + r() * 136, r() * 1024, 1.5 + r() * 2.5, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function shaftTex(): THREE.CanvasTexture {
  return tex("light-shaft", 64, 512, (g) => {
    const h = g.createLinearGradient(0, 0, 64, 0);
    h.addColorStop(0, "rgba(255,248,214,0)");
    h.addColorStop(0.5, "rgba(255,248,214,1)");
    h.addColorStop(1, "rgba(255,248,214,0)");
    g.fillStyle = h;
    g.fillRect(0, 0, 64, 512);
    g.globalCompositeOperation = "destination-in";
    const v = g.createLinearGradient(0, 0, 0, 512);
    v.addColorStop(0, "rgba(0,0,0,0.9)");
    v.addColorStop(0.7, "rgba(0,0,0,0.35)");
    v.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = v;
    g.fillRect(0, 0, 64, 512);
  });
}

function treeline(key: string, color: string, seed: number): THREE.CanvasTexture {
  return tex(key, 1024, 256, (g) => {
    g.clearRect(0, 0, 1024, 256);
    g.fillStyle = color;
    const r = rand(seed);
    for (let x = -20; x < 1050; x += 26 + r() * 30) {
      const h = 110 + r() * 120;
      if (r() > 0.4) {
        g.beginPath();
        g.moveTo(x - 34, 256);
        g.lineTo(x, 256 - h);
        g.lineTo(x + 34, 256);
        g.fill();
      } else {
        g.beginPath();
        g.arc(x, 256 - h * 0.7, 30 + r() * 26, 0, Math.PI * 2);
        g.fill();
        g.fillRect(x - 30, 256 - h * 0.7, 60, h);
      }
    }
    g.fillRect(0, 220, 1024, 36);
  });
}

function planks(): THREE.CanvasTexture {
  return tex("crate-planks", 256, 256, (g) => {
    g.fillStyle = "#c98d4f";
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) {
      g.fillStyle = y % 128 === 0 ? "#d79c5c" : "#bf8246";
      g.fillRect(0, y + 2, 256, 60);
      g.strokeStyle = "rgba(92,50,18,0.5)";
      g.lineWidth = 3;
      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.moveTo(0, y + 12 + k * 13);
        g.bezierCurveTo(80, y + 8 + k * 13, 170, y + 18 + k * 13, 256, y + 12 + k * 13);
        g.globalAlpha = 0.25;
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    g.strokeStyle = "#8a5426";
    g.lineWidth = 22;
    g.strokeRect(11, 11, 234, 234);
    g.beginPath();
    g.moveTo(20, 20);
    g.lineTo(236, 236);
    g.stroke();
    g.fillStyle = "#5b3a1e";
    for (const [x, y] of [[22, 22], [234, 22], [22, 234], [234, 234]]) {
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function bark(): THREE.CanvasTexture {
  const t = tex("bark", 128, 256, (g) => {
    g.fillStyle = "#7a4a28";
    g.fillRect(0, 0, 128, 256);
    const r = rand(5);
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = r() > 0.5 ? "#5e3519" : "#94613a";
      g.lineWidth = 2 + r() * 4;
      const x = r() * 128;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 8, 80, x - 8, 170, x + 4, 256);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ───────────────────────── forest props ───────────────────────── */

const LEAF = [0x2f8a4a, 0x3fa356, 0x57b85a, 0x1f6b38, 0x6cc46a];

export function roundTree(x: number, z: number, s = 1, seed = 1): THREE.Group {
  const r = rand(seed);
  const group = new THREE.Group();
  group.userData.occlude = "trunk";
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.26 * s, 2.1 * s, 7), lit(0xffffff, { map: bark() }));
  trunk.position.y = 1.05 * s;
  group.add(trunk);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const rad = (0.85 + r() * 0.5) * s;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), lit(LEAF[Math.floor(r() * LEAF.length)], { roughness: 0.9 }));
    ball.position.set((r() - 0.5) * 1.3 * s, (2.2 + r() * 1.1) * s, (r() - 0.5) * 1.0 * s);
    group.add(ball);
  }
  group.position.set(x, 0, z);
  group.userData.block = { hx: 0.55 * s, hz: 0.55 * s };
  return group;
}

function fern(x: number, z: number, s: number): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.12 * s, 0.9 * s, 4), lit(i % 2 ? 0x3c9a48 : 0x56b452));
    blade.position.y = 0.32 * s;
    blade.rotation.z = Math.cos((i / 5) * Math.PI * 2) * 0.7;
    blade.rotation.x = Math.sin((i / 5) * Math.PI * 2) * 0.7;
    group.add(blade);
  }
  group.position.set(x, 0, z);
  return group;
}

function mushroom(x: number, z: number, s: number): THREE.Group {
  const group = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.09 * s, 0.26 * s, 8), lit(0xfff3df));
  stem.position.y = 0.13 * s;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2 * s, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), lit(0xe63946, { roughness: 0.5 }));
  cap.position.y = 0.24 * s;
  group.add(stem, cap);
  for (let i = 0; i < 4; i++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035 * s, 6, 4), lit(0xffffff));
    const a = i * 1.7;
    dot.position.set(Math.cos(a) * 0.12 * s, 0.37 * s, Math.sin(a) * 0.12 * s);
    group.add(dot);
  }
  group.position.set(x, 0, z);
  group.userData.block = { hx: 0.32 * s, hz: 0.32 * s };
  return group;
}

function flowerPatch(x: number, z: number, seed: number): THREE.Group {
  const r = rand(seed);
  const group = new THREE.Group();
  const colors = [0xff8fab, 0xffd166, 0xffffff, 0xc77dff, 0xff6b6b];
  for (let i = 0; i < 6; i++) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 4), lit(0x3f8f3f));
    const fx = (r() - 0.5) * 0.8;
    const fz = (r() - 0.5) * 0.8;
    stem.position.set(fx, 0.15, fz);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), lit(colors[Math.floor(r() * colors.length)], { roughness: 0.6 }));
    head.position.set(fx, 0.31, fz);
    group.add(stem, head);
  }
  group.position.set(x, 0, z);
  return group;
}

function rock(x: number, z: number, s: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 * s, 0), lit(0x9aa5ad, { roughness: 0.95 }));
  mesh.scale.set(1.3, 0.7, 1);
  mesh.position.set(x, 0.18 * s, z);
  mesh.rotation.y = x * 3.1;
  mesh.userData.block = { hx: 0.45 * s, hz: 0.4 * s };
  return mesh;
}

function log(x: number, z: number, len: number, rot: number): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, len, 10), lit(0xffffff, { map: bark() }));
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.28;
  const end = new THREE.Mesh(new THREE.CircleGeometry(0.27, 12), lit(0xe3b779));
  end.position.set(len / 2 + 0.01, 0.28, 0);
  end.rotation.y = Math.PI / 2;
  group.add(body, end);
  group.position.set(x, 0, z);
  group.rotation.y = rot;
  const reach = Math.max(len / 2, 0.4);
  group.userData.block = { hx: reach, hz: reach };
  return group;
}

export interface Bird {
  root: THREE.Group;
  wings: THREE.Mesh[];
}

export function makeBird(color = 0x3a86ff): Bird {
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lit(color, { roughness: 0.6 }));
  body.scale.set(1, 0.85, 1.5);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), lit(color));
  head.position.set(0, 0.08, -0.2);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 5), lit(0xffb703));
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 0.07, -0.32);
  root.add(body, head, beak);
  const wings: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.18), lit(color === 0x3a86ff ? 0x8ecae6 : 0xffd6a5));
    wing.geometry.translate(0.17 * side, 0, 0);
    wing.position.set(0.06 * side, 0.04, 0);
    root.add(wing);
    wings.push(wing);
  }
  noRay(root);
  return { root, wings };
}

export function flapBird(bird: Bird, t: number, speed = 16): void {
  const a = Math.sin(t * speed) * 0.9;
  bird.wings[0].rotation.z = -a;
  bird.wings[1].rotation.z = a;
}

/* ───────────────────────── hiding spots ───────────────────────── */

export type SpotKind = "bush" | "crate" | "trunk" | "ship";

export interface HideSpot {
  kind: SpotKind;
  group: THREE.Group;
  /** Half the visual width, for where a kid peeks out. */
  half: number;
  /** Contact radius on the ground. */
  radius: number;
}

export function hideBush(seed: number): HideSpot {
  const r = rand(seed * 97 + 3);
  const group = new THREE.Group();
  const balls: [number, number, number, number][] = [
    [0, 0.72, 0, 0.82],
    [-0.62, 0.55, 0.18, 0.62],
    [0.64, 0.52, 0.14, 0.6],
    [-0.3, 1.12, -0.05, 0.55],
    [0.34, 1.08, 0.02, 0.52],
    [0, 0.42, 0.48, 0.5],
  ];
  const tints = [0x2d8a4e, 0x3aa35a, 0x2a7a44, 0x4cb563];
  for (const [x, y, z, s] of balls) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(s, 12, 9), lit(tints[Math.floor(r() * tints.length)], { roughness: 0.92 }));
    ball.position.set(x, y, z);
    group.add(ball);
  }
  const berry = r() > 0.5 ? 0xff5d8f : 0xffd23f;
  for (let i = 0; i < 9; i++) {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), lit(berry, { roughness: 0.4 }));
    const a = r() * Math.PI * 2;
    dot.position.set(Math.cos(a) * 0.75, 0.5 + r() * 0.8, 0.35 + Math.abs(Math.sin(a)) * 0.35);
    group.add(dot);
  }
  group.userData.block = { hx: 1.4, hz: 1.25 };
  return { kind: "bush", group, half: 1.2, radius: 1.35 };
}

export function crateStack(): HideSpot {
  const group = new THREE.Group();
  const mat = lit(0xffffff, { map: planks(), roughness: 0.85 });
  const place = (x: number, y: number, z: number, ry: number, s = 1) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1 * s, 1 * s, 1 * s), mat);
    crate.position.set(x, y, z);
    crate.rotation.y = ry;
    group.add(crate);
  };
  place(-0.53, 0.5, 0, 0.05);
  place(0.53, 0.5, 0.05, -0.08);
  place(0.02, 1.45, 0, 0.22, 0.9);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.8, 12), lit(0x2a9d8f, { roughness: 0.55 }));
  barrel.position.set(1.25, 0.4, 0.35);
  group.add(barrel);
  group.userData.block = { hx: 1.15, hz: 0.7 };
  return { kind: "crate", group, half: 1.05, radius: 1.2 };
}

export function bigTrunk(seed: number): HideSpot {
  const r = rand(seed * 31 + 9);
  const group = new THREE.Group();
  group.userData.occlude = "trunk";
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.72, 5.2, 12), lit(0xffffff, { map: bark() }));
  trunk.position.y = 2.6;
  group.add(trunk);
  for (let i = 0; i < 4; i++) {
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 6), lit(0x6b4024));
    const a = (i / 4) * Math.PI * 2 + 0.4;
    root.position.set(Math.cos(a) * 0.62, 0.2, Math.sin(a) * 0.62);
    root.rotation.z = -Math.cos(a) * 1.1;
    root.rotation.x = Math.sin(a) * 1.1;
    group.add(root);
  }
  for (let i = 0; i < 6; i++) {
    const rad = 1.0 + r() * 0.5;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(rad, 12, 9), lit(LEAF[Math.floor(r() * LEAF.length)], { roughness: 0.9 }));
    ball.position.set((r() - 0.5) * 2.0, 5.4 + r() * 1.2, (r() - 0.5) * 1.4 - 0.4);
    group.add(ball);
  }
  group.add(mushroom(0.75, 0.55, 1.1));
  group.add(mushroom(0.95, 0.35, 0.7));
  group.userData.block = { hx: 0.85, hz: 0.85 };
  return { kind: "trunk", group, half: 0.62, radius: 0.95 };
}

export function landedShip(): HideSpot {
  const group = new THREE.Group();
  group.userData.occlude = "ship";
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 0.75, 20), lit(0x8fa8ba, { metalness: 0.35, roughness: 0.4 }));
  base.position.y = 0.38;
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.2, 22, 12), lit(0xdde9f1, { metalness: 0.45, roughness: 0.3 }));
  hull.scale.set(1.75, 0.42, 1.75);
  hull.position.y = 1.0;
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.08, 8, 32), lit(0x2ec4b6, { emissive: 0x2ec4b6, emissiveIntensity: 0.5 }));
  band.rotation.x = Math.PI / 2;
  band.position.y = 1.0;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    lit(0x9ee7ff, { metalness: 0.1, roughness: 0.12, transparent: true, opacity: 0.85, emissive: 0x2a7fa8, emissiveIntensity: 0.25 }),
  );
  dome.position.y = 1.3;
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 5), lit(0xbfcbd4, { metalness: 0.5 }));
  antenna.position.y = 2.25;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lit(0xff595e, { emissive: 0xff595e, emissiveIntensity: 0.9 }));
  tip.position.y = 2.55;
  tip.userData.blink = 1;
  group.add(base, hull, band, dome, antenna, tip);
  const lights = [0xffd166, 0xff8fab, 0x8ecae6, 0x95d5b2];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 6),
      lit(lights[i % lights.length], { emissive: lights[i % lights.length], emissiveIntensity: 0.9 }),
    );
    bulb.position.set(Math.cos(a) * 2.02, 1.0, Math.sin(a) * 2.02);
    bulb.userData.blink = i + 2;
    group.add(bulb);
  }
  const ramp = box(0.9, 0.06, 1.1, 0xbfcbd4);
  ramp.position.set(0.0, 0.2, 1.65);
  ramp.rotation.x = 0.32;
  group.add(ramp);
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), new THREE.MeshBasicMaterial({ color: 0x3b6b3a, transparent: true, opacity: 0.35, depthWrite: false }));
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.02;
  group.add(scorch);
  group.scale.setScalar(0.9);
  group.userData.block = { hx: 1.6, hz: 1.6 };
  return { kind: "ship", group, half: 1.55, radius: 1.75 };
}

/* ───────────────────────── the forest ───────────────────────── */

export function buildDeepForest(): LivePlace & { birds: Bird[] } {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), lit(0xffffff, { map: forestFloor(), roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);
  const path = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 26),
    new THREE.MeshStandardMaterial({ map: dirtPath(), transparent: true, depthWrite: false, roughness: 1 }),
  );
  path.rotation.x = -Math.PI / 2;
  path.rotation.z = 0.12;
  path.position.set(0.3, 0.015, -4);
  group.add(path);

  const r = rand(42);
  // Clearing ring: trees thick around the edges, open in the middle where kids hide.
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const rad = 8.5 + r() * 9;
    const x = Math.cos(a) * rad * 1.05;
    const z = -3 + Math.sin(a) * rad;
    if (z > 0.5 && Math.abs(x) < 10.5) continue;
    if (r() > 0.45) group.add(roundTree(x, z, 0.9 + r() * 0.7, i + 1));
    else group.add(tree(x, z, 1.2 + r() * 0.9, true));
  }
  // Deep rows that fade into fog.
  for (let i = 0; i < 40; i++) {
    const x = -30 + r() * 60;
    const z = -20 - r() * 14;
    group.add(r() > 0.5 ? tree(x, z, 2 + r() * 1.4, true) : roundTree(x, z, 1.4 + r(), 100 + i));
  }
  // Framing trees close to the camera side.
  for (const [x, z, s] of [[-8.4, 3.5, 1.5], [8.6, 3.0, 1.6], [-9.2, -0.5, 1.3], [9.4, -1.2, 1.4]] as const) group.add(roundTree(x, z, s, Math.round(x * 7)));

  for (const [key, color, z, y, w, seed] of [
    ["treeline-a", "#7dab8e", -40, 5.5, 120, 3],
    ["treeline-b", "#a7cbb3", -52, 7.5, 150, 8],
  ] as const) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 16), new THREE.MeshBasicMaterial({ map: treeline(key, color, seed), transparent: true, alphaTest: 0.2, fog: false }));
    plane.position.set(0, y, z);
    noRay(plane);
    group.add(plane);
  }

  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const rad = 5.5 + r() * 4;
    const x = Math.cos(a) * rad;
    const z = -3 + Math.sin(a) * rad * 0.8;
    const k = i % 4;
    if (k === 0) group.add(fern(x, z, 0.9 + r() * 0.6));
    else if (k === 1) group.add(mushroom(x, z, 0.8 + r()));
    else if (k === 2) group.add(flowerPatch(x, z, i));
    else group.add(rock(x, z, 0.7 + r() * 0.8));
  }
  for (let i = 0; i < 14; i++) group.add(flowerPatch(-6 + r() * 12, -9 + r() * 13, 50 + i));
  group.add(log(-4.6, 0.6, 2.6, 0.25));
  group.add(log(5.2, -8.6, 2.2, -0.4));

  const shafts: THREE.Mesh[] = [];
  const shaftMat = () => new THREE.MeshBasicMaterial({ map: shaftTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.32, fog: false, side: THREE.DoubleSide });
  for (const [x, z, w, rot] of [[-3.5, -6, 2.4, 0.38], [2.2, -9, 3.0, 0.42], [5.8, -4, 1.8, 0.36], [-0.8, -12, 3.4, 0.4], [-6.5, -10, 2.2, 0.35]] as const) {
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w, 13), shaftMat());
    shaft.position.set(x, 5.6, z);
    shaft.rotation.z = rot;
    shaft.renderOrder = 5;
    noRay(shaft);
    shafts.push(shaft);
    group.add(shaft);
  }

  const birds: Bird[] = [];
  for (let i = 0; i < 3; i++) {
    const bird = makeBird(i === 1 ? 0xff7b54 : 0x3a86ff);
    bird.root.userData.circle = { cx: -2 + i * 3, cz: -9 - i * 2, rad: 3 + i, speed: 0.5 + i * 0.12, y: 5.2 + i * 0.6, phase: i * 2 };
    birds.push(bird);
    group.add(bird.root);
  }

  const blinkers: THREE.Mesh[] = [];
  return {
    group,
    birds,
    tick(t) {
      shafts.forEach((shaft, i) => {
        (shaft.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.1 * Math.sin(t * 0.7 + i * 1.3);
      });
      for (const bird of birds) {
        const c = bird.root.userData.circle as { cx: number; cz: number; rad: number; speed: number; y: number; phase: number };
        const a = t * c.speed + c.phase;
        bird.root.position.set(c.cx + Math.cos(a) * c.rad, c.y + Math.sin(t * 1.3 + c.phase) * 0.3, c.cz + Math.sin(a) * c.rad);
        bird.root.rotation.y = -a;
        flapBird(bird, t + c.phase, 14);
      }
      void blinkers;
    },
  };
}

/* ───────────────────────── chalk + court ───────────────────────── */

function asphalt(): THREE.CanvasTexture {
  const t = tex("asphalt", 512, 512, (g) => {
    g.fillStyle = "#6e7a86";
    g.fillRect(0, 0, 512, 512);
    const r = rand(21);
    for (let i = 0; i < 5000; i++) {
      const v = 90 + Math.floor(r() * 60);
      g.fillStyle = `rgb(${v},${v + 8},${v + 16})`;
      g.fillRect(r() * 512, r() * 512, 2, 2);
    }
    g.globalAlpha = 0.08;
    g.fillStyle = "#1d2630";
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      g.ellipse(r() * 512, r() * 512, 30 + r() * 60, 14 + r() * 30, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 9);
  return t;
}

function lawn(): THREE.CanvasTexture {
  const t = tex("court-lawn", 256, 256, (g) => {
    g.fillStyle = "#6cc35a";
    g.fillRect(0, 0, 256, 256);
    const r = rand(4);
    const c = ["#7fd36a", "#5cb24c", "#8ddf78", "#58a948"];
    for (let i = 0; i < 140; i++) {
      g.fillStyle = c[i % c.length];
      g.beginPath();
      g.ellipse(r() * 256, r() * 256, 6 + r() * 12, 4 + r() * 6, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 16);
  return t;
}

function courtLines(): THREE.CanvasTexture {
  return tex("court-lines", 512, 1024, (g) => {
    g.fillStyle = "#3b7dd8";
    g.fillRect(0, 0, 512, 1024);
    g.fillStyle = "#e4572e";
    g.fillRect(156, 0, 200, 380);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 10;
    g.strokeRect(10, 10, 492, 1004);
    g.strokeRect(156, 10, 200, 370);
    g.beginPath();
    g.arc(256, 380, 100, 0, Math.PI);
    g.stroke();
    g.beginPath();
    g.arc(256, 60, 400, 0.15, Math.PI - 0.15);
    g.stroke();
    g.beginPath();
    g.moveTo(10, 1014);
    g.lineTo(502, 1014);
    g.stroke();
    g.beginPath();
    g.arc(256, 1014, 110, Math.PI, Math.PI * 2);
    g.stroke();
  });
}

function fenceTex(): THREE.CanvasTexture {
  const t = tex("chainlink", 128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.strokeStyle = "rgba(200,210,220,0.95)";
    g.lineWidth = 4;
    for (let k = -128; k < 256; k += 32) {
      g.beginPath();
      g.moveTo(k, 0);
      g.lineTo(k + 128, 128);
      g.stroke();
      g.beginPath();
      g.moveTo(k + 128, 0);
      g.lineTo(k, 128);
      g.stroke();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 1.2);
  return t;
}

function facade(): THREE.CanvasTexture {
  return tex("school-facade", 1024, 256, (g) => {
    g.fillStyle = "#f2c38b";
    g.fillRect(0, 0, 1024, 256);
    g.fillStyle = "#e9a96b";
    for (let y = 0; y < 256; y += 16) g.fillRect(0, y, 1024, 2);
    for (let x = 40; x < 1000; x += 120) {
      for (const y of [40, 140]) {
        g.fillStyle = "#ffffff";
        g.fillRect(x - 6, y - 6, 92, 72);
        g.fillStyle = "#8ed1fc";
        g.fillRect(x, y, 80, 60);
        g.fillStyle = "rgba(255,255,255,0.5)";
        g.fillRect(x + 6, y + 6, 20, 48);
        g.fillStyle = "#ffffff";
        g.fillRect(x + 38, y, 4, 60);
      }
    }
    g.fillStyle = "#c0392b";
    g.fillRect(470, 150, 84, 106);
  });
}

function chalkDoodle(kind: "sun" | "star" | "heart" | "flower" | "rainbow" | "smile", color: string): THREE.CanvasTexture {
  return tex(`doodle-${kind}-${color}`, 256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.lineCap = "round";
    g.lineJoin = "round";
    const r = rand(kind.length * 13 + color.length);
    const pass = (draw: () => void) => {
      for (let k = 0; k < 3; k++) {
        g.save();
        g.translate((r() - 0.5) * 4, (r() - 0.5) * 4);
        g.globalAlpha = 0.45;
        draw();
        g.restore();
      }
    };
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 9;
    if (kind === "sun") {
      pass(() => {
        g.beginPath();
        g.arc(128, 128, 46, 0, Math.PI * 2);
        g.stroke();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          g.beginPath();
          g.moveTo(128 + Math.cos(a) * 64, 128 + Math.sin(a) * 64);
          g.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100);
          g.stroke();
        }
      });
    } else if (kind === "star") {
      pass(() => {
        g.beginPath();
        for (let i = 0; i <= 10; i++) {
          const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
          const rr = i % 2 ? 40 : 100;
          const x = 128 + Math.cos(a) * rr;
          const y = 128 + Math.sin(a) * rr;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      });
    } else if (kind === "heart") {
      pass(() => {
        g.beginPath();
        g.moveTo(128, 210);
        g.bezierCurveTo(20, 130, 50, 40, 128, 90);
        g.bezierCurveTo(206, 40, 236, 130, 128, 210);
        g.stroke();
      });
    } else if (kind === "flower") {
      pass(() => {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          g.beginPath();
          g.ellipse(128 + Math.cos(a) * 50, 110 + Math.sin(a) * 50, 32, 22, a, 0, Math.PI * 2);
          g.stroke();
        }
        g.beginPath();
        g.arc(128, 110, 22, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.moveTo(128, 160);
        g.lineTo(128, 250);
        g.stroke();
      });
    } else if (kind === "rainbow") {
      const bands = ["#ff6b6b", "#ffb347", "#ffe066", "#7bd389", "#6ec6ff", "#b39ddb"];
      bands.forEach((band, i) => {
        g.strokeStyle = band;
        g.lineWidth = 14;
        for (let k = 0; k < 3; k++) {
          g.globalAlpha = 0.5;
          g.beginPath();
          g.arc(128 + (r() - 0.5) * 3, 220, 110 - i * 16, Math.PI, Math.PI * 2);
          g.stroke();
        }
      });
    } else {
      pass(() => {
        g.beginPath();
        g.arc(128, 128, 90, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.arc(128, 140, 50, 0.2, Math.PI - 0.2);
        g.stroke();
        g.beginPath();
        g.arc(95, 100, 8, 0, Math.PI * 2);
        g.arc(161, 100, 8, 0, Math.PI * 2);
        g.fill();
      });
    }
    // Chalk grain: knock out specks so it reads as drawn on rough ground.
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 2600; i++) g.fillRect(r() * 256, r() * 256, 2, 2);
    g.globalCompositeOperation = "source-over";
  });
}

export function decal(texture: THREE.Texture, w: number, h: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  noRay(mesh);
  return mesh;
}

function bench(x: number, z: number, ry: number): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const slat = box(1.8, 0.06, 0.14, i % 2 ? 0xd98e4a : 0xe39c58);
    slat.position.set(0, 0.48, -0.18 + i * 0.18);
    group.add(slat);
  }
  const back = box(1.8, 0.32, 0.06, 0xd98e4a);
  back.position.set(0, 0.8, -0.3);
  group.add(back);
  for (const sx of [-0.8, 0.8]) {
    const leg = box(0.08, 0.48, 0.5, 0x2d3a46);
    leg.position.set(sx, 0.24, 0);
    group.add(leg);
  }
  group.position.set(x, 0, z);
  group.rotation.y = ry;
  group.userData.block = { hx: 0.95, hz: 0.42 };
  return group;
}

function hoop(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.3, 10), lit(0x2d3a46, { metalness: 0.4, roughness: 0.4 }));
  pole.position.y = 1.65;
  const arm = box(0.12, 0.12, 0.8, 0x2d3a46);
  arm.position.set(0, 3.1, 0.4);
  const board = box(1.8, 1.1, 0.06, 0xffffff);
  board.position.set(0, 3.3, 0.82);
  const square = box(0.6, 0.45, 0.02, 0xe4572e);
  square.position.set(0, 3.1, 0.86);
  const inner = box(0.48, 0.33, 0.025, 0xffffff);
  inner.position.set(0, 3.1, 0.865);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 8, 20), lit(0xff7f11, { metalness: 0.3 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(0, 2.85, 1.12);
  const net = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.16, 0.42, 12, 3, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true }));
  net.position.set(0, 2.62, 1.12);
  group.add(pole, arm, board, square, inner, rim, net);
  group.position.set(x, 0, z);
  return group;
}

export interface CourtPlace extends LivePlace {
  flags: THREE.Mesh[];
}

export function buildCourtSide(): CourtPlace {
  const group = new THREE.Group();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), lit(0xffffff, { map: lawn(), roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.01;
  group.add(grass);
  const slab = new THREE.Mesh(new THREE.PlaneGeometry(22, 40), lit(0xffffff, { map: asphalt(), roughness: 0.95 }));
  slab.rotation.x = -Math.PI / 2;
  slab.position.set(4, 0, -10);
  group.add(slab);
  const curb = box(22.4, 0.16, 0.3, 0xd9dee3);
  curb.position.set(4, 0.08, 10.1);
  group.add(curb);
  for (const sx of [-7.1, 15.1]) {
    const side = box(0.3, 0.16, 40, 0xd9dee3);
    side.position.set(sx, 0.08, -10);
    group.add(side);
  }
  const court = decal(courtLines(), 7.5, 15);
  court.position.set(9.6, 0.006, -10.5);
  court.rotation.z = Math.PI;
  group.add(court);
  group.add(hoop(9.6, -18.4));

  // Chain-link fence behind the court and along the far side.
  const fenceMat = new THREE.MeshBasicMaterial({ map: fenceTex(), transparent: true, alphaTest: 0.3, side: THREE.DoubleSide });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(26, 2.6), fenceMat);
  back.position.set(4, 1.3, -29.5);
  group.add(back);
  const sideFence = new THREE.Mesh(new THREE.PlaneGeometry(40, 2.6), fenceMat);
  sideFence.rotation.y = -Math.PI / 2;
  sideFence.position.set(15, 1.3, -10);
  group.add(sideFence);
  for (let i = 0; i <= 13; i++) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6), lit(0xaab4be, { metalness: 0.5 }));
    post.position.set(-9 + i * 2, 1.35, -29.5);
    group.add(post);
  }
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 26, 6), lit(0xaab4be, { metalness: 0.5 }));
  rail.rotation.z = Math.PI / 2;
  rail.position.set(4, 2.62, -29.5);
  group.add(rail);

  // School behind the fence, trees and hills beyond.
  const school = new THREE.Mesh(new THREE.BoxGeometry(30, 7, 4), [
    lit(0xe9b27a),
    lit(0xe9b27a),
    lit(0xc9824d),
    lit(0xc9824d),
    lit(0xffffff, { map: facade() }),
    lit(0xe9b27a),
  ]);
  school.position.set(2, 3.5, -40);
  group.add(school);
  const roof = box(31, 0.5, 4.6, 0xc0392b);
  roof.position.set(2, 7.2, -40);
  group.add(roof);
  const r = rand(77);
  for (let i = 0; i < 16; i++) group.add(r() > 0.5 ? roundTree(-24 + i * 3.4, -33 - r() * 3, 1.2 + r() * 0.5, 200 + i) : tree(-24 + i * 3.4, -33 - r() * 3, 2 + r(), true));
  for (let i = 0; i < 9; i++) group.add(roundTree(-11 - r() * 5, 6 - i * 4.2, 1.1 + r() * 0.6, 300 + i));
  for (let i = 0; i < 6; i++) group.add(roundTree(18 + r() * 4, 4 - i * 5.5, 1.2 + r() * 0.5, 400 + i));
  for (const [key, color, z, y, w, seed] of [["court-hills", "#9ccfa9", -60, 6, 160, 12]] as const) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 16), new THREE.MeshBasicMaterial({ map: treeline(key, color, seed), transparent: true, alphaTest: 0.2, fog: false }));
    plane.position.set(0, y, z);
    noRay(plane);
    group.add(plane);
  }
  group.add(bench(-5.6, -3, Math.PI / 2));
  group.add(bench(-5.6, -11, Math.PI / 2));
  group.add(bench(5.2, 2.5, -Math.PI / 2));

  // Chalk doodles around the path.
  const doodles: [Parameters<typeof chalkDoodle>[0], string, number, number, number][] = [
    ["sun", "#ffe066", -3.9, 1.2, 1.7],
    ["heart", "#ff8fab", 3.6, -1.5, 1.2],
    ["star", "#8ecae6", -3.7, -6.5, 1.3],
    ["flower", "#c9f27b", 3.8, -6.8, 1.4],
    ["smile", "#ffd6a5", -3.9, -12.5, 1.3],
    ["star", "#ffe066", 3.7, -11.8, 1.1],
    ["heart", "#b39ddb", -3.4, 4.2, 1.0],
  ];
  for (const [kind, color, x, z, s] of doodles) {
    const d = decal(chalkDoodle(kind, color), s, s);
    d.position.set(x, 0.008, z);
    d.rotation.z = x * 0.2;
    group.add(d);
  }

  // A bucket of chalk at the start.
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.32, 14, 1, true), lit(0x3a86ff, { side: THREE.DoubleSide }));
  bucket.position.set(-2.6, 0.16, 3.6);
  group.add(bucket);
  ["#ff6b6b", "#ffe066", "#7bd389", "#ffffff", "#c77dff"].forEach((c, i) => {
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 6), lit(new THREE.Color(c).getHex()));
    stick.position.set(-2.6 + (i - 2) * 0.07, 0.34, 3.6 + ((i % 2) - 0.5) * 0.08);
    stick.rotation.z = (i - 2) * 0.15;
    group.add(stick);
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), lit(0xff7f11, { roughness: 0.6 }));
  ball.position.set(7.4, 0.24, -14);
  group.add(ball);

  // Bunting over the path.
  const flags: THREE.Mesh[] = [];
  const flagColors = [0xff6b6b, 0xffd166, 0x06d6a0, 0x118ab2, 0xc77dff];
  for (const z of [-1.2, -15]) {
    for (const sx of [-4.3, 4.3]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.6, 6), lit(0xf1f5f9, { metalness: 0.3 }));
      pole.position.set(sx, 1.8, z);
      group.add(pole);
    }
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 8.6, 4), lit(0x555555));
    line.rotation.z = Math.PI / 2;
    line.position.set(0, 3.45, z);
    group.add(line);
    for (let i = 0; i < 14; i++) {
      const shape = new THREE.Shape();
      shape.moveTo(-0.2, 0);
      shape.lineTo(0.2, 0);
      shape.lineTo(0, -0.42);
      shape.closePath();
      const flag = new THREE.Mesh(new THREE.ShapeGeometry(shape), lit(flagColors[i % flagColors.length], { side: THREE.DoubleSide }));
      const fx = -4.0 + i * 0.62;
      flag.position.set(fx, 3.45 - Math.sin(((fx + 4.3) / 8.6) * Math.PI) * 0.4, z);
      flag.userData.phase = i * 0.7 + z;
      flags.push(flag);
      group.add(flag);
    }
  }
  noRay(group);
  return {
    group,
    flags,
    tick(t) {
      for (const flag of flags) flag.rotation.x = Math.sin(t * 2.4 + (flag.userData.phase as number)) * 0.35;
    },
  };
}

/* ───────────────────────── chalk squares ───────────────────────── */

export const CHALK = ["#ff6b6b", "#ffd166", "#06d6a0", "#4cc9f0", "#c77dff", "#ff9f1c"];

export function chalkLabel(id: string): string {
  if (!id) return id;
  if (id.toLowerCase() === "beep") return "beep";
  return id;
}

/** A hopscotch square drawn in chalk. state: fresh outline, tried (smudged), or done (filled). */
export function chalkSquareTex(id: string, color: string, state: "fresh" | "tried" | "done"): THREE.CanvasTexture {
  return tex(`hop-${id}-${color}-${state}`, 256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const r = rand(id.charCodeAt(0) * 7 + color.length + state.length);
    g.lineCap = "round";
    g.lineJoin = "round";
    if (state === "done") {
      g.fillStyle = color;
      g.globalAlpha = 0.75;
      g.fillRect(22, 22, 212, 212);
      g.globalAlpha = 1;
    } else {
      g.fillStyle = color;
      g.globalAlpha = state === "tried" ? 0.06 : 0.14;
      g.fillRect(22, 22, 212, 212);
      g.globalAlpha = 1;
    }
    g.strokeStyle = state === "tried" ? "rgba(255,255,255,0.55)" : color;
    g.lineWidth = 12;
    for (let k = 0; k < 3; k++) {
      g.globalAlpha = 0.55;
      g.beginPath();
      g.moveTo(18 + r() * 6, 18 + r() * 6);
      g.lineTo(238 - r() * 6, 20 + r() * 6);
      g.lineTo(236 - r() * 6, 238 - r() * 6);
      g.lineTo(20 + r() * 6, 236 - r() * 6);
      g.closePath();
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = state === "done" ? "#ffffff" : state === "tried" ? "rgba(255,255,255,0.45)" : "#ffffff";
    g.strokeStyle = g.fillStyle;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (id === "beep") {
      g.lineWidth = 14;
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        g.arc(110, 128, 40 + k * 36, -0.8, 0.8);
        g.stroke();
      }
    } else {
      const word = chalkLabel(id);
      const chalkPx = word.length <= 1 ? 156 : word.length === 2 ? 112 : 84;
      g.font = `700 ${chalkPx}px Fredoka, 'Trebuchet MS', Verdana, sans-serif`;
      for (let k = 0; k < 3; k++) {
        g.globalAlpha = 0.6;
        g.fillText(chalkLabel(id), 128 + (r() - 0.5) * 5, 140 + (r() - 0.5) * 5);
      }
      g.globalAlpha = 1;
    }
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 1800; i++) g.fillRect(r() * 256, r() * 256, 2, 2);
    g.globalCompositeOperation = "source-over";
  });
}

export function ringTex(): THREE.CanvasTexture {
  return tex("hop-ring", 256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(255,255,255,1)";
    g.lineWidth = 14;
    g.setLineDash([26, 16]);
    g.strokeRect(12, 12, 232, 232);
  });
}

export function homeTex(): THREE.CanvasTexture {
  return tex("hop-home", 512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    const bands = ["#ff6b6b", "#ffb347", "#ffe066", "#7bd389", "#6ec6ff", "#b39ddb"];
    bands.forEach((band, i) => {
      g.strokeStyle = band;
      g.lineWidth = 26;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.arc(256, 400, 230 - i * 28, Math.PI, Math.PI * 2);
      g.stroke();
    });
    g.globalAlpha = 1;
    g.fillStyle = "#ffe066";
    g.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const rr = i % 2 ? 34 : 80;
      const x = 256 + Math.cos(a) * rr;
      const y = 330 + Math.sin(a) * rr;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.fill();
    g.strokeStyle = "#ffffff";
    g.lineWidth = 12;
    g.strokeRect(40, 400, 432, 90);
    const r = rand(99);
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 4000; i++) g.fillRect(r() * 512, r() * 512, 2, 2);
    g.globalCompositeOperation = "source-over";
  });
}
