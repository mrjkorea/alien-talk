import * as THREE from "three";

function dotTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d");
  if (!g) return new THREE.Texture();
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.4, "rgba(255,255,255,0.85)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const VERT = `
attribute float size; attribute float alpha; attribute vec3 color;
varying float vA; varying vec3 vC; uniform float scale;
void main(){ vA = alpha; vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0);
  float depth = max(0.8, -mv.z);
  gl_PointSize = min(18.0, size * scale / depth);
  if (-mv.z < 0.8) vA = 0.0;
  gl_Position = projectionMatrix * mv; }`;
const FRAG = `
uniform sampler2D map; varying float vA; varying vec3 vC;
void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC, t.a * vA); if (gl_FragColor.a < 0.02) discard; }`;

interface Speck {
  life: number;
  max: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  g: number;
  drag: number;
  s: number;
  r: number;
  gg: number;
  b: number;
}

export interface Particles {
  points: THREE.Points;
  emit(o: Partial<Speck> & { x: number; y: number; z: number; color?: number; size?: number; life?: number; force?: boolean }): void;
  burst(x: number, y: number, z: number, n: number, o?: { speed?: number; up?: number; life?: number; size?: number; color?: number; colors?: number[]; g?: number; spread?: number; force?: boolean }): void;
  update(dt: number): void;
  setBudget(v: number): void;
  setScale(v: number): void;
  clear(): void;
}

export function createParticles(max = 480): Particles {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const alpha = new Float32Array(max);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("alpha", new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: dotTexture() }, scale: { value: 280 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const pool: Speck[] = [];
  for (let i = 0; i < max; i++) pool.push({ life: 0, max: 1, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, g: 6, drag: 1.4, s: 0.3, r: 1, gg: 1, b: 1 });
  let head = 0;
  let budget = 1;
  const tmp = new THREE.Color();

  function emit(o: Partial<Speck> & { x: number; y: number; z: number; color?: number; size?: number; life?: number; force?: boolean }): void {
    if (Math.random() > budget && !o.force) return;
    const p = pool[head];
    head = (head + 1) % max;
    p.life = p.max = o.life || 0.7;
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.vx = o.vx || 0;
    p.vy = o.vy || 0;
    p.vz = o.vz || 0;
    p.g = o.g == null ? 7 : o.g;
    p.drag = o.drag == null ? 1.4 : o.drag;
    p.s = o.size || 0.35;
    tmp.set(o.color == null ? 0xffffff : o.color);
    p.r = tmp.r;
    p.gg = tmp.g;
    p.b = tmp.b;
  }

  function burst(x: number, y: number, z: number, n: number, o: { speed?: number; up?: number; life?: number; size?: number; color?: number; colors?: number[]; g?: number; spread?: number; force?: boolean } = {}): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.speed || 4) * (0.45 + Math.random() * 0.7);
      const color = o.colors ? o.colors[(Math.random() * o.colors.length) | 0] : o.color;
      emit({
        x: x + (Math.random() - 0.5) * (o.spread || 0.4),
        y: y + Math.random() * 0.2,
        z: z + (Math.random() - 0.5) * (o.spread || 0.4),
        vx: Math.cos(a) * sp,
        vz: Math.sin(a) * sp,
        vy: (o.up || 3.5) * (0.45 + Math.random()),
        life: (o.life || 0.8) * (0.65 + Math.random() * 0.5),
        size: (o.size || 0.4) * (0.6 + Math.random() * 0.7),
        color,
        g: o.g,
        force: o.force,
      });
    }
  }

  function update(dt: number): void {
    for (let i = 0; i < max; i++) {
      const p = pool[i];
      if (p.life > 0) {
        p.life -= dt;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vz *= d;
        p.vy = p.vy * d - p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.04 && p.g > 0) {
          p.y = 0.04;
          p.vy *= -0.25;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
      }
      const k = Math.max(0, p.life / p.max);
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.life > 0 ? p.y : -99;
      pos[i * 3 + 2] = p.z;
      col[i * 3] = p.r;
      col[i * 3 + 1] = p.gg;
      col[i * 3 + 2] = p.b;
      size[i] = p.s * (0.65 + 0.5 * (1 - k));
      alpha[i] = Math.min(1, k * 1.5);
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.size.needsUpdate = true;
    geo.attributes.alpha.needsUpdate = true;
  }

  return {
    points,
    emit,
    burst,
    update,
    setBudget(v: number) {
      budget = v;
    },
    setScale(v: number) {
      mat.uniforms.scale.value = v;
    },
    clear() {
      for (const p of pool) p.life = 0;
    },
  };
}

const CONFETTI = [0xffd166, 0xff8eb8, 0x8ecae6, 0xf5d20a, 0x95d5b2, 0xfff6e4, 0xc77dff];

export function confetti(fx: Particles, x: number, y: number, z: number, n = 12): void {
  fx.burst(x, y, z, Math.min(n, 10), { colors: CONFETTI, speed: 2.2, up: 2.4, life: 0.7, size: 0.12, g: 6, spread: 0.35, force: true });
}

export function dust(fx: Particles, x: number, y: number, z: number, n = 8): void {
  fx.burst(x, y, z, Math.min(n, 4), { color: 0xe6d3b3, speed: 0.8, up: 0.28, life: 0.22, size: 0.06, g: 4, spread: 0.16 });
}
