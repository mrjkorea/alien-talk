import * as THREE from "three";

const cache = new Map<string, THREE.CanvasTexture>();

export function tex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  draw(g);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, texture);
  return texture;
}

export function lit(color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.04, ...extra });
}

export function box(w: number, h: number, d: number, color: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lit(color));
}

function wood(): THREE.CanvasTexture {
  return tex("wood", 512, 512, (g) => {
    g.fillStyle = "#c4844a";
    g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 46) {
      g.fillStyle = y % 92 === 0 ? "#b8743a" : "#d19658";
      g.fillRect(0, y, 512, 44);
      g.strokeStyle = "rgba(90,48,18,0.25)";
      g.strokeRect(0, y, 512, 44);
    }
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 10;
    g.strokeRect(36, 36, 440, 440);
    g.beginPath();
    g.arc(256, 256, 70, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(256, 36);
    g.lineTo(256, 476);
    g.moveTo(36, 256);
    g.lineTo(476, 256);
    g.stroke();
  });
}

function grass(): THREE.CanvasTexture {
  return tex("grass", 256, 256, (g) => {
    g.fillStyle = "#62c456";
    g.fillRect(0, 0, 256, 256);
    const blobs = ["#7ed36a", "#4eaa48", "#8fe07a", "#3f9a3a", "#a6e08a"];
    for (let i = 0; i < 90; i++) {
      g.fillStyle = blobs[i % blobs.length];
      const x = (i * 53) % 256;
      const y = (i * 37) % 256;
      g.beginPath();
      g.ellipse(x, y, 10 + (i % 5) * 3, 7 + (i % 4) * 2, i, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function rubber(): THREE.CanvasTexture {
  return tex("rubber", 256, 256, (g) => {
    const colors = ["#e23b3b", "#3d6ea8", "#f5d20a", "#3cbf6a"];
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        g.fillStyle = colors[(x + y) % colors.length];
        g.fillRect(x * 64, y * 64, 64, 64);
      }
    }
  });
}

function road(): THREE.CanvasTexture {
  const texture = tex("road", 256, 512, (g) => {
    g.fillStyle = "#4d5560";
    g.fillRect(0, 0, 256, 512);
    g.fillStyle = "#f4f7fb";
    g.fillRect(0, 0, 14, 512);
    g.fillRect(242, 0, 14, 512);
    g.fillStyle = "#f5d20a";
    for (let y = 20; y < 512; y += 64) g.fillRect(118, y, 20, 32);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 8);
  return texture;
}

function windows(): THREE.CanvasTexture {
  return tex("windows", 128, 256, (g) => {
    g.fillStyle = "#f7f1e6";
    g.fillRect(0, 0, 128, 256);
    for (let y = 16; y < 240; y += 40) {
      for (let x = 14; x < 110; x += 36) {
        g.fillStyle = Math.random() > 0.25 ? "#9ad7ff" : "#ffe08a";
        g.fillRect(x, y, 24, 26);
        g.strokeStyle = "#1b2830";
        g.lineWidth = 3;
        g.strokeRect(x, y, 24, 26);
      }
    }
  });
}

export function tree(x: number, z: number, scale = 1, pine = false): THREE.Group {
  const group = new THREE.Group();
  group.userData.occlude = "trunk";
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * scale, 0.18 * scale, 1.05 * scale, 6), lit(0x6b3e22));
  trunk.position.y = 0.52 * scale;
  group.add(trunk);
  if (pine) {
    const greens = [0x1b5a36, 0x2d7a48, 0x49a35c];
    greens.forEach((color, i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry((1.05 - i * 0.22) * scale, 1.25 * scale, 8), lit(color));
      cone.position.y = (1.15 + i * 0.72) * scale;
      group.add(cone);
    });
  } else {
    const puff = [0x2f8a4a, 0x57b85a, 0x1f6b38];
    puff.forEach((color, i) => {
      const ball = new THREE.Mesh(new THREE.SphereGeometry((0.72 - i * 0.08) * scale, 8, 6), lit(color));
      ball.position.set(((i % 2) - 0.5) * 0.35 * scale, (1.35 + i * 0.28) * scale, (i - 1) * 0.12 * scale);
      group.add(ball);
    });
  }
  group.position.set(x, 0, z);
  group.userData.block = { hx: 0.42 * scale, hz: 0.42 * scale };
  return group;
}

/** A marker the games read as a box the cast cannot walk through. */
export function solid(parent: THREE.Object3D, x: number, z: number, hx: number, hz: number): void {
  const mark = new THREE.Object3D();
  mark.position.set(x, 0, z);
  mark.userData.block = { hx, hz };
  parent.add(mark);
}

export function tickPlace(root: THREE.Object3D, t: number): void {
  root.traverse((obj) => {
    const swing = obj.userData.swing as number | undefined;
    if (swing != null) obj.rotation.z = Math.sin(t * 1.7 + swing) * 0.38;
    const bob = obj.userData.bob as number | undefined;
    if (bob != null) obj.position.y = (obj.userData.baseY as number) + Math.sin(t * 2 + bob) * 0.06;
  });
}

function addLights(group: THREE.Group, spots: [number, number, number][]): void {
  for (const [x, y, z] of spots) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xfff4c8, emissive: 0xffe7a0, emissiveIntensity: 0.8, roughness: 0.4 }),
    );
    lamp.position.set(x, y, z);
    group.add(lamp);
  }
}

function court(): THREE.CanvasTexture {
  return tex("court", 1024, 1024, (g) => {
    g.fillStyle = "#d08948";
    g.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 1024; y += 28) {
      g.fillStyle = y % 56 === 0 ? "#c47b3c" : "#e09a58";
      g.fillRect(0, y, 1024, 26);
      g.strokeStyle = "rgba(90,42,16,0.18)";
      g.strokeRect(0, y, 1024, 26);
    }
    g.strokeStyle = "rgba(255,255,255,0.92)";
    g.lineWidth = 10;
    g.strokeRect(70, 70, 884, 884);
    g.beginPath();
    g.moveTo(512, 70);
    g.lineTo(512, 954);
    g.stroke();
    g.beginPath();
    g.arc(512, 512, 118, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(61,110,168,0.28)";
    g.fillRect(70, 300, 210, 424);
    g.fillStyle = "rgba(226,59,59,0.22)";
    g.fillRect(744, 300, 210, 424);
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.strokeRect(150, 360, 150, 304);
    g.strokeRect(724, 360, 150, 304);
    g.beginPath();
    g.arc(300, 512, 70, -Math.PI / 2, Math.PI / 2);
    g.stroke();
    g.beginPath();
    g.arc(724, 512, 70, Math.PI / 2, -Math.PI / 2);
    g.stroke();
  });
}

function gymMural(): THREE.CanvasTexture {
  return tex("gymmural2", 1024, 512, (g) => {
    const wall = g.createLinearGradient(0, 0, 0, 512);
    wall.addColorStop(0, "#fff8ec");
    wall.addColorStop(0.42, "#f6e2c4");
    wall.addColorStop(1, "#e4c198");
    g.fillStyle = wall;
    g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 4; i++) {
      const x = 48 + i * 248;
      g.fillStyle = "#f7f1e6";
      g.fillRect(x, 28, 196, 118);
      const pane = g.createLinearGradient(x, 28, x + 196, 146);
      pane.addColorStop(0, "#9ad7ff");
      pane.addColorStop(0.55, "#fff6d0");
      pane.addColorStop(1, "#8ecae6");
      g.fillStyle = pane;
      g.fillRect(x + 8, 36, 180, 102);
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x + 98, 36);
      g.lineTo(x + 98, 138);
      g.moveTo(x + 8, 87);
      g.lineTo(x + 188, 87);
      g.stroke();
      if (i === 2) {
        g.fillStyle = "rgba(255,244,180,0.95)";
        g.beginPath();
        g.arc(x + 150, 62, 16, 0, Math.PI * 2);
        g.fill();
      }
    }
    const pads = ["#e23b3b", "#f5d20a", "#3d6ea8", "#3cbf6a", "#ff8eb8", "#8ecae6", "#c77dff", "#f47b20"];
    pads.forEach((color, i) => {
      g.fillStyle = color;
      g.fillRect(28 + i * 126, 168, 108, 52);
      g.strokeStyle = "rgba(20,28,36,0.28)";
      g.lineWidth = 3;
      g.strokeRect(28 + i * 126, 168, 108, 52);
    });
    g.fillStyle = "#3d6ea8";
    g.beginPath();
    g.ellipse(170, 292, 78, 48, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#1b2830";
    g.lineWidth = 6;
    g.stroke();
    g.beginPath();
    g.ellipse(170, 292, 28, 16, 0, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "#e23b3b";
    g.beginPath();
    g.ellipse(854, 292, 78, 48, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = "#f4e7d2";
    g.fillRect(0, 360, 1024, 152);
    for (let x = 0; x < 1024; x += 72) {
      g.fillStyle = x % 144 === 0 ? "#d9c4a2" : "#f7efe2";
      g.fillRect(x, 360, 70, 152);
      g.strokeStyle = "rgba(120,82,40,0.18)";
      g.strokeRect(x, 360, 70, 152);
    }
    g.fillStyle = "#c47b3c";
    g.fillRect(0, 348, 1024, 14);
  });
}

function bleachers(side: number): THREE.Group {
  const group = new THREE.Group();
  const metal = lit(0x8d97a3, { metalness: 0.45, roughness: 0.35 });
  // Sideline seats against the wall, off the court, so nobody stands on them.
  for (let i = 0; i < 3; i++) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 2.2), lit(i === 0 ? 0xd7a15a : 0xc4844a, { roughness: 0.62 }));
    seat.position.set(side * (6.15 - i * 0.28), 0.28 + i * 0.28, -1.1);
    const riser = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 2.2), lit(i % 2 ? 0x2a4d78 : 0x3d6ea8));
    riser.position.set(side * (6.4 - i * 0.28), 0.14 + i * 0.28, -1.1);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28 + i * 0.28, 0.08), metal);
    leg.position.set(side * (6.15 - i * 0.28), (0.28 + i * 0.28) / 2, -2.05);
    const leg2 = leg.clone();
    leg2.position.z = -0.15;
    group.add(seat, riser, leg, leg2);
  }
  solid(group, side * 6.15, -1.1, 0.55, 1.2);
  return group;
}

export function buildGym(): THREE.Group {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 15), lit(0xffffff, { map: court(), roughness: 0.42, metalness: 0.04 }));
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 4.8), lit(0xffffff, { map: gymMural(), roughness: 0.86 }));
  mural.position.set(0, 2.45, -7.35);
  const sideMat = lit(0xf4e4cc, { roughness: 0.88 });
  const left = new THREE.Mesh(new THREE.PlaneGeometry(15, 4.8), sideMat);
  left.position.set(-7.05, 2.45, -0.4);
  left.rotation.y = Math.PI / 2;
  const right = left.clone();
  right.position.x = 7.05;
  right.rotation.y = -Math.PI / 2;
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(14.2, 15), lit(0xfff3df, { roughness: 0.92 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = 4.85;
  group.add(mural, left, right, ceiling);
  const pads = [0xe23b3b, 0x3d6ea8, 0xf5d20a, 0x3cbf6a];
  pads.forEach((color, i) => {
    for (const side of [-1, 1]) {
      const pad = box(0.18, 1.15, 1.35, color);
      pad.position.set(side * 6.9, 0.85, 1.4 - i * 1.7);
      group.add(pad);
    }
  });
  group.add(bleachers(-1), bleachers(1));
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.1, 8), lit(0xd7dde4, { metalness: 0.5, roughness: 0.28 }));
  pole.position.set(-3.4, 1.55, -6.7);
  const board = box(1.15, 0.78, 0.06, 0xf7f7f7);
  board.position.set(-3.4, 3.15, -6.55);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 16), lit(0xe23b3b, { metalness: 0.35 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.set(-3.4, 2.72, -6.35);
  group.add(pole, board, rim);
  solid(group, -3.4, -6.7, 0.4, 0.4);
  const pennant = [0xe23b3b, 0xf5d20a, 0x3d6ea8, 0x3cbf6a, 0xff8eb8, 0x8ecae6, 0xc77dff];
  for (let i = -6; i <= 6; i++) {
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 3), lit(pennant[(i + 6) % pennant.length]));
    flag.rotation.z = Math.PI;
    flag.position.set(i * 0.85, 3.72, -6.9);
    group.add(flag);
  }
  for (const [x, z] of [[-2.2, 0.6], [2.2, 0.6], [0, -3.4]] as const) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6), lit(0x2b2f36));
    cord.position.set(x, 4.5, z);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xffe7a0, emissiveIntensity: 0.9, roughness: 0.35 }),
    );
    bulb.position.set(x, 4.05, z);
    const pool = new THREE.PointLight(0xfff1c4, 0.55, 9);
    pool.position.set(x, 3.7, z);
    group.add(cord, bulb, pool);
  }
  return group;
}

export function buildPlayground(): THREE.Group {
  const group = new THREE.Group();
  const lawn = grass();
  lawn.wrapS = lawn.wrapT = THREE.RepeatWrapping;
  lawn.repeat.set(6, 6);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), lit(0xffffff, { map: lawn, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);
  const padTex = rubber();
  padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping;
  padTex.repeat.set(3, 2);
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(14, 16), lit(0xffffff, { map: padTex, roughness: 0.7 }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, 0.02, -3);
  group.add(pad);
  const frame = lit(0xf47b20, { metalness: 0.25, roughness: 0.45 });
  for (const x of [-1.6, 1.6]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), frame);
    post.position.set(x, 1.2, -5.5);
    group.add(post);
    solid(group, x, -5.5, 0.32, 0.32);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 6), frame);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 2.35, -5.5);
  group.add(bar);
  for (const [x, phase] of [[-0.7, 0], [0.7, 1.4]] as const) {
    const seat = new THREE.Group();
    seat.position.set(x, 2.3, -5.5);
    seat.userData.swing = phase;
    const ropeL = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.3, 4), lit(0x1b2830));
    ropeL.position.set(-0.18, -0.65, 0);
    const ropeR = ropeL.clone();
    ropeR.position.x = 0.18;
    const plank = box(0.7, 0.08, 0.28, 0xf5d20a);
    plank.position.y = -1.3;
    seat.add(ropeL, ropeR, plank);
    group.add(seat);
  }
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 3.2), lit(0xff5a5a));
  slide.position.set(4.2, 1.05, -4.2);
  slide.rotation.x = 0.45;
  const ladder = box(0.7, 1.6, 0.08, 0x3d6ea8);
  ladder.position.set(4.2, 0.8, -5.6);
  group.add(slide, ladder);
  solid(group, 4.2, -4.3, 0.55, 1.9);
  solid(group, 4.2, -5.6, 0.45, 0.4);
  for (let i = 0; i < 9; i++) {
    group.add(tree(-7.2, 2.2 - i * 1.7, 0.85 + (i % 3) * 0.12, true));
    group.add(tree(7.4, 1.6 - i * 1.7, 0.9 + (i % 2) * 0.15, i % 3 !== 1));
  }
  group.add(tree(-4.5, -8.5, 1.3, true));
  group.add(tree(4.8, -9, 1.15, true));
  group.add(tree(0, -11, 1.5, true));
  return group;
}

export function buildStreet(): THREE.Group {
  const group = new THREE.Group();
  const sidewalk = new THREE.Mesh(new THREE.PlaneGeometry(22, 48), lit(0xd9d3c7, { roughness: 0.9 }));
  sidewalk.rotation.x = -Math.PI / 2;
  sidewalk.position.z = -16;
  group.add(sidewalk);
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 48), lit(0xffffff, { map: road(), roughness: 0.86 }));
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, 0.02, -16);
  group.add(asphalt);
  const colors = [0xf6d7a8, 0xf08a7a, 0x8ecae6, 0xf7f1e6, 0x95d5b2, 0xffd166];
  const win = windows();
  for (let i = 0; i < 8; i++) {
    const h = 3.2 + (i % 4) * 1.1;
    for (const side of [-1, 1]) {
      const building = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 3.4), lit(0xffffff, { map: win, roughness: 0.7 }));
      building.position.set(side * 5.4, h / 2, -2.5 - i * 4.6);
      const roof = box(3.4, 0.2, 3.6, colors[(i + side) % colors.length]);
      roof.position.set(side * 5.4, h + 0.1, -2.5 - i * 4.6);
      group.add(building, roof);
      solid(group, side * 5.4, -2.5 - i * 4.6, 1.7, 1.8);
    }
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), lit(0x2b2f36, { metalness: 0.4 }));
    lamp.position.set(i % 2 ? 2.6 : -2.6, 1.2, -1 - i * 4.6);
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xfff1c1, emissive: 0xffe08a, emissiveIntensity: 0.7 }),
    );
    glow.position.y = 1.3;
    lamp.add(glow);
    group.add(lamp);
    solid(group, i % 2 ? 2.6 : -2.6, -1 - i * 4.6, 0.22, 0.22);
  }
  return group;
}

export function buildForest(): THREE.Group {
  const group = new THREE.Group();
  const lawn = grass();
  lawn.wrapS = lawn.wrapT = THREE.RepeatWrapping;
  lawn.repeat.set(8, 8);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), lit(0x3f7d46, { map: lawn, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 22), lit(0xc4a574, { roughness: 1 }));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0.02, -6);
  group.add(path);
  for (let i = 0; i < 36; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const row = Math.floor(i / 2);
    const x = side * (3.4 + (row % 3) * 1.5);
    const z = 1.5 - row * 1.35;
    if (Math.abs(x) < 2.2 && z > -2) continue;
    group.add(tree(x, z, 0.95 + (i % 4) * 0.16, i % 5 !== 0));
  }
  const ship = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), lit(0xd7e6ef, { metalness: 0.35, roughness: 0.35 }));
  hull.scale.set(1.5, 0.45, 1.5);
  hull.position.y = 1.3;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), lit(0x8ecae6, { metalness: 0.2, roughness: 0.25, transparent: true, opacity: 0.85 }));
  dome.position.y = 1.7;
  for (const [x, z] of [[0.7, 0.4], [-0.7, 0.4], [0, -0.7]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.9, 5), lit(0x2aa8b8, { metalness: 0.3 }));
    leg.position.set(x, 0.45, z);
    ship.add(leg);
  }
  ship.add(hull, dome);
  ship.position.set(6.5, 0, -8);
  group.add(ship);
  solid(group, 6.5, -8, 1.7, 1.7);
  return group;
}

export function bush(): THREE.Group {
  const group = new THREE.Group();
  const mat = lit(0x2d6a4f, { roughness: 0.9 });
  for (const [x, z, s] of [[0, 0, 0.7], [-0.4, 0.15, 0.5], [0.38, 0.1, 0.48]] as const) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), mat);
    ball.position.set(x, s * 0.85, z);
    group.add(ball);
  }
  return group;
}

export function buildChalk(): THREE.Group {
  const group = new THREE.Group();
  const lawn = grass();
  lawn.wrapS = lawn.wrapT = THREE.RepeatWrapping;
  lawn.repeat.set(4, 4);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), lit(0xffffff, { map: lawn }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(8, 14), lit(0xd7efe0, { roughness: 0.95 }));
  court.rotation.x = -Math.PI / 2;
  court.position.set(0, 0.01, -2);
  group.add(court);
  for (let i = -4; i <= 4; i++) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 5), lit(0x6b7280, { metalness: 0.4 }));
    post.position.set(i * 0.9, 0.55, -8);
    group.add(post);
  }
  const rail = box(7.4, 0.08, 0.08, 0x9aa3ad);
  rail.position.set(0, 1.05, -8);
  group.add(rail);
  solid(group, 0, -8, 3.8, 0.28);
  for (let i = 0; i < 6; i++) {
    group.add(tree(-6.4, 2 - i * 1.8, 0.9 + (i % 2) * 0.2, i % 2 === 0));
    group.add(tree(6.5, 1.2 - i * 1.8, 1 + (i % 3) * 0.12, true));
  }
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 14), lit(0xe23b3b, { metalness: 0.3 }));
  hoop.position.set(5.2, 2.4, -6.5);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), lit(0xd7dde4, { metalness: 0.4 }));
  post.position.set(5.2, 1.2, -6.8);
  group.add(hoop, post);
  solid(group, 5.2, -6.8, 0.32, 0.32);
  return group;
}

export function chalkSquare(w = 1.55): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (g) {
    g.fillStyle = "#fff6d8";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#f07167";
    g.lineWidth = 16;
    g.strokeRect(16, 16, 224, 224);
    g.strokeStyle = "rgba(40,40,40,0.28)";
    g.lineWidth = 6;
    g.strokeRect(28, 28, 200, 200);
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, w), lit(0xffffff, { map: texture, roughness: 1 }));
  mesh.userData.face = texture;
  return mesh;
}

export function buildPark(): THREE.Group {
  const group = new THREE.Group();
  const lawn = grass();
  lawn.wrapS = lawn.wrapT = THREE.RepeatWrapping;
  lawn.repeat.set(5, 5);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), lit(0xffffff, { map: lawn }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    group.add(tree(Math.cos(a) * 13, -2 + Math.sin(a) * 10, 0.85 + (i % 3) * 0.2, i % 2 === 0));
  }
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 8), lit(0xd5e4ee, { metalness: 0.3, roughness: 0.4 }));
  hull.scale.set(1.6, 0.42, 1.6);
  hull.position.set(0, 1.35, -16);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), lit(0x7ec8e3, { roughness: 0.2, metalness: 0.2 }));
  dome.position.set(0, 1.8, -16);
  group.add(hull, dome);
  solid(group, 0, -16, 2.1, 2.1);
  return group;
}

export function stone(letter: string, open: boolean, passed: boolean): THREE.Group {
  const group = new THREE.Group();
  const color = passed ? 0xffd166 : open ? 0xfffdf8 : 0xc5ced6;
  const rock = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.28, 8), lit(color, { roughness: 0.7 }));
  rock.position.y = 0.16;
  group.add(rock);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d");
  if (g) {
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = open ? "#1b2830" : "#8d99ae";
    g.font = `700 ${letter.length > 3 ? 64 : letter.length > 1 ? 92 : 150}px Verdana, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(letter, 128, 140);
  }
  const labelTex = new THREE.CanvasTexture(canvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.7),
    new THREE.MeshStandardMaterial({ map: labelTex, transparent: true, roughness: 0.6 }),
  );
  label.position.y = 0.55;
  group.add(label);
  group.userData.bob = letter.charCodeAt(0);
  group.userData.baseY = 0;
  return group;
}
