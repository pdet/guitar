import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EMBER_FRAG, EMBER_VERT, FIRE_FRAG, FIRE_VERT, SKY_FRAG, SKY_VERT } from './shaders';

export const FIRE_POSITION = new THREE.Vector3(0, 0, -54);
const MOON = new THREE.Vector3(-0.55, 0.42, -0.9).normalize();
const TRAIL_NEAR = 12;
const TRAIL_FAR = 150;

/** Sideways offset of the trail; straight in front of the fire, winding further out. */
export function trailX(z: number) {
  const k = THREE.MathUtils.smoothstep(z, TRAIL_NEAR + 4, 60);
  return k * (13 * Math.sin(z * 0.052) + 4 * Math.sin(z * 0.13 + 1));
}

const lanternZ = (i: number, count: number) =>
  THREE.MathUtils.lerp(TRAIL_FAR - 14, TRAIL_NEAR + 8, count > 1 ? i / (count - 1) : 1);
const lanternSide = (i: number) => (i % 2 ? 1 : -1);

/** Camera placement for looking at lantern `i`, with the previous one glowing in the foreground. */
export function trailShot(i: number, count: number) {
  const z = lanternZ(i, count);
  const eyeZ = z + 21;
  const x = trailX(z) + lanternSide(i) * 3;
  return {
    eye: new THREE.Vector3(trailX(eyeZ) + lanternSide(i) * 2.4, 4.1, eyeZ),
    look: new THREE.Vector3(x * 0.55 + trailX(z - 12) * 0.45, 3.0, z - 6),
  };
}

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function hills(x: number, z: number) {
  return (
    2.6 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.038) +
    1.3 * Math.sin(x * 0.11 + z * 0.07) +
    0.5 * Math.sin(x * 0.31) * Math.sin(z * 0.27)
  );
}

function groundHeight(x: number, z: number) {
  const fromTrail = Math.abs(x - trailX(z));
  const fromFire = Math.hypot(x, z - FIRE_POSITION.z);
  const clear = z < TRAIL_NEAR ? Math.min(Math.abs(x) * 0.8, Math.max(fromFire * 0.7, Math.abs(x) * 0.8)) : fromTrail;
  const k = THREE.MathUtils.smoothstep(clear, 5, 34);
  return k * (hills(x, z) + 2.2 * k);
}

/** The night around the player: sky, forest, trail, lanterns and the campfire. */
export class World {
  readonly group = new THREE.Group();
  readonly lanterns: { position: THREE.Vector3; root: THREE.Group; object: THREE.Group }[] = [];

  /** 0..1: how well the fire is fed. Eased toward. */
  heat = 0.5;
  /** 0..1: northern lights for a full streak. Eased toward. */
  aurora = 0;

  private readonly sky: THREE.ShaderMaterial;
  private readonly flames: THREE.ShaderMaterial[] = [];
  private readonly embers: THREE.ShaderMaterial;
  private readonly fireLight = new THREE.PointLight('#ff8a3d', 900, 90, 1.7);
  private readonly lanternLight = new THREE.PointLight('#ffb765', 0, 26, 1.6);
  private readonly skyLight = new THREE.HemisphereLight('#6d9bb0', '#1c2a24', 1.05);
  private readonly skyPlain = new THREE.Color('#6d9bb0');
  private readonly skyAurora = new THREE.Color('#58f0a6');
  private readonly glows: THREE.Sprite[] = [];
  private readonly lamps: THREE.MeshStandardMaterial[] = [];
  private readonly fireGlow: THREE.Sprite;
  private shownHeat = 0.5;
  private selected = 0;

  constructor(lessonCount: number) {
    this.sky = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: { uTime: { value: 0 }, uAurora: { value: 0 }, uMoon: { value: MOON } },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(380, 48, 24), this.sky);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.group.add(dome);

    const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonFace(), transparent: true, depthWrite: false, fog: false }));
    face.position.copy(MOON).multiplyScalar(350);
    face.scale.setScalar(24);
    face.renderOrder = -9.5;
    this.group.add(face);

    this.group.add(this.skyLight);
    const moon = new THREE.DirectionalLight('#a9cbe0', 1.15);
    moon.position.set(-55, 60, -30);
    this.group.add(moon);

    const glowTexture = makeGlow();
    this.addGround();
    this.addMountains();
    this.addTrees(lessonCount);
    this.embers = this.addFire();
    this.fireGlow = sprite(glowTexture, '#ff6a1f', 32, 0.2);
    this.fireGlow.position.copy(FIRE_POSITION).setY(4.5);
    this.group.add(this.fireGlow);
    this.addCamp();
    this.addLanterns(lessonCount, glowTexture);
    this.group.add(this.lanternLight);
  }

  setLanterns(lit: boolean[], selected: number) {
    this.selected = selected;
    this.lamps.forEach((lamp, i) => {
      // One post per lesson: shorter modules have a shorter trail.
      this.lanterns[i]!.root.visible = i < lit.length;
      const on = lit[i] ?? false;
      lamp.emissiveIntensity = on ? 1.7 : i === selected ? 0.7 : 0.05;
      this.glows[i]!.material.opacity = on ? 0.55 : i === selected ? 0.25 : 0;
    });
    this.lanternLight.position.copy(this.lanterns[selected]!.position).add(new THREE.Vector3(selected % 2 ? -1.6 : 1.6, 3.1, 1.6));
    this.lanternLight.intensity = lit[selected] ? 26 : 15;
  }

  update(dt: number, time: number) {
    this.shownHeat += (this.heat - this.shownHeat) * Math.min(1, dt * 1.8);
    const u = this.sky.uniforms;
    u.uTime!.value = time;
    u.uAurora!.value += (this.aurora - u.uAurora!.value) * Math.min(1, dt * 0.8);
    this.skyLight.color.copy(this.skyPlain).lerp(this.skyAurora, u.uAurora!.value * 0.8);
    this.skyLight.intensity = 1.05 + 0.9 * u.uAurora!.value;
    for (const f of this.flames) {
      f.uniforms.uTime!.value = time;
      f.uniforms.uHeat!.value = this.shownHeat;
    }
    this.embers.uniforms.uTime!.value = time;
    this.embers.uniforms.uHeat!.value = this.shownHeat;
    const flicker = 0.86 + 0.09 * Math.sin(time * 11.3) + 0.07 * Math.sin(time * 17.7 + 1.3) + 0.05 * Math.sin(time * 5.1);
    this.fireLight.intensity = (300 + 900 * this.shownHeat) * flicker;
    this.fireGlow.material.opacity = (0.1 + 0.2 * this.shownHeat) * (0.9 + 0.1 * flicker);
    this.lanterns.forEach((l, i) => {
      l.object.rotation.z = Math.sin(time * 0.9 + i * 1.7) * (i === this.selected ? 0.05 : 0.03);
    });
  }

  setPixelScale(scale: number) {
    this.embers.uniforms.uPixel!.value = scale;
  }

  private addGround() {
    const geo = new THREE.PlaneGeometry(320, 360, 128, 144);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 10);
    const pos = geo.attributes.position!;
    const colors = new Float32Array(pos.count * 3);
    const grass = new THREE.Color('#1d3029');
    const moss = new THREE.Color('#263c2c');
    const dirt = new THREE.Color('#8a6b48');
    const c = new THREE.Color();
    const rnd = random(5);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, groundHeight(x, z) - 0.02 + rnd() * 0.05);
      const path = z > -30 ? 1 - THREE.MathUtils.smoothstep(Math.abs(x - trailX(z)), 1.6, 4.2) : 0;
      const pit = 1 - THREE.MathUtils.smoothstep(Math.hypot(x, z - FIRE_POSITION.z), 6, 16);
      c.copy(grass).lerp(moss, rnd()).lerp(dirt, Math.max(path, pit) * (0.75 + 0.25 * rnd()));
      c.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.group.add(new THREE.Mesh(geo, mat));
  }

  private addMountains() {
    const layers: [number, number, string][] = [
      [300, 58, '#12303b'],
      [245, 38, '#0d2530'],
      [195, 22, '#091c24'],
    ];
    layers.forEach(([radius, height, color], layer) => {
      const steps = 220;
      const verts: number[] = [];
      const ridge = (a: number) => {
        let h = 0;
        let amp = 1;
        let f = 3 + layer;
        for (let o = 0; o < 5; o++) {
          h += amp * Math.abs(Math.sin(a * f + layer * 2.1 + o * 1.9));
          amp *= 0.5;
          f *= 2.1;
        }
        return height * (0.25 + 0.42 * h);
      };
      for (let i = 0; i < steps; i++) {
        const a0 = (i / steps) * Math.PI * 2;
        const a1 = ((i + 1) / steps) * Math.PI * 2;
        const p = (a: number, y: number) => [Math.sin(a) * radius, y, Math.cos(a) * radius];
        const h0 = ridge(a0);
        const h1 = i === steps - 1 ? ridge(0) : ridge(a1);
        verts.push(...p(a0, -20), ...p(a1, -20), ...p(a1, h1), ...p(a0, -20), ...p(a1, h1), ...p(a0, h0));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }));
      mesh.renderOrder = -9 + layer;
      this.group.add(mesh);
    });
  }

  private addTrees(lessonCount: number) {
    // Nothing may grow between the camera and any lantern.
    const views = Array.from({ length: lessonCount }, (_, i) => {
      const { eye, look } = trailShot(i, lessonCount);
      const back = eye.clone().sub(look).setY(0).normalize();
      return new THREE.Line3(eye.clone().addScaledVector(back, 3).setY(0), look.setY(0));
    });
    const nearest = new THREE.Vector3();
    const spot = new THREE.Vector3();
    const inView = (x: number, z: number) =>
      views.some((v) => v.closestPointToPoint(spot.set(x, 0, z), true, nearest).distanceTo(spot) < 8.5);

    const parts: THREE.BufferGeometry[] = [];
    const paint = (g: THREE.BufferGeometry, color: string) => {
      const c = new THREE.Color(color);
      const n = g.attributes.position!.count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g.index ? g.toNonIndexed() : g;
    };
    const trunk = new THREE.CylinderGeometry(0.22, 0.34, 2.2, 6);
    trunk.translate(0, 1.1, 0);
    parts.push(paint(trunk, '#4a3626'));
    for (let i = 0; i < 4; i++) {
      const cone = new THREE.ConeGeometry(2.5 - i * 0.5, 3.4 - i * 0.25, 8, 1);
      cone.rotateY(i * 0.7);
      cone.translate(0, 2.7 + i * 1.75, 0);
      parts.push(paint(cone, ['#1f4a3c', '#24543f', '#295d45', '#30684c'][i]!));
    }
    const geo = mergeGeometries(parts);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    const spots: THREE.Matrix4[] = [];
    const rnd = random(77);
    const q = new THREE.Quaternion();
    for (let tries = 0; tries < 6000 && spots.length < 780; tries++) {
      const x = (rnd() - 0.5) * 250;
      const z = -150 + rnd() * 330;
      const gap = z > TRAIL_NEAR ? 7 + 4 * rnd() : 17 + 5 * rnd();
      const fromPath = z > TRAIL_NEAR ? Math.abs(x - trailX(z)) : z > -76 ? Math.abs(x) : 99;
      if (fromPath < gap || inView(x, z)) continue;
      const s = 0.75 + rnd() * 1.15;
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.06, rnd() * 6.28, (rnd() - 0.5) * 0.06));
      spots.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, groundHeight(x, z) - 0.2, z),
          q,
          new THREE.Vector3(s, s * (0.9 + rnd() * 0.5), s),
        ),
      );
    }
    const trees = new THREE.InstancedMesh(geo, mat, spots.length);
    const tint = new THREE.Color();
    spots.forEach((m, i) => {
      trees.setMatrixAt(i, m);
      trees.setColorAt(i, tint.setHSL(0.42 + rnd() * 0.06, 0.12, 0.68 + rnd() * 0.3));
    });
    this.group.add(trees);
  }

  private addFire() {
    const pit = new THREE.Group();
    pit.position.copy(FIRE_POSITION);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.translate(0, 0.5, 0);
    for (const [seed, width, height, dx] of [
      [0, 13, 16, 0],
      [1, 9, 12, -2.1],
      [2, 9, 11, 2.2],
    ] as const) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: FIRE_VERT,
        fragmentShader: FIRE_FRAG,
        uniforms: { uTime: { value: 0 }, uHeat: { value: 0.5 }, uSeed: { value: seed }, uPower: { value: seed === 0 ? 1.0 : 0.6 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flame = new THREE.Mesh(plane, mat);
      flame.scale.set(width, height, 1);
      flame.position.set(dx, 0.1, seed * 0.2);
      flame.frustumCulled = false;
      this.flames.push(mat);
      pit.add(flame);
    }

    const bark = new THREE.MeshStandardMaterial({ color: '#4b3322', roughness: 1, emissive: '#ff4a10', emissiveIntensity: 0.14 });
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 5.6, 7), bark);
      const a = (i / 6) * Math.PI * 2;
      log.position.set(Math.cos(a) * 1.5, 1.1, Math.sin(a) * 1.5);
      log.rotation.set(Math.sin(a) * -0.95, 0, Math.cos(a) * 0.95);
      pit.add(log);
    }
    const stone = new THREE.MeshStandardMaterial({ color: '#6f6a63', roughness: 1, flatShading: true });
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75 + 0.22 * Math.sin(i * 7)), stone);
      rock.position.set(Math.cos(a) * 4.4, 0.35, Math.sin(a) * 4.4);
      rock.rotation.set(i, i * 2, i * 3);
      pit.add(rock);
    }
    this.fireLight.position.set(0, 5, 1);
    pit.add(this.fireLight);

    const count = 260;
    const seeds = new Float32Array(count * 4);
    const rnd = random(31);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    const mat = new THREE.ShaderMaterial({
      vertexShader: EMBER_VERT,
      fragmentShader: EMBER_FRAG,
      uniforms: { uTime: { value: 0 }, uHeat: { value: 0.5 }, uPixel: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    pit.add(points);
    this.group.add(pit);
    return mat;
  }

  /** Two tents and log benches, so the clearing looks lived in. */
  private addCamp() {
    const bark = new THREE.MeshStandardMaterial({ color: '#5d412b', roughness: 1 });
    for (const [x, z, turn] of [
      [-9.5, -51, 0.5],
      [9.5, -51, -0.5],
    ] as const) {
      const bench = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.75, 6.5, 9), bark);
      bench.rotation.set(Math.PI / 2, 0, turn);
      bench.position.set(x, 0.65, z);
      this.group.add(bench);
    }
    for (const [x, z, turn, color] of [
      [-14.5, -62, 0.55, '#c9853f'],
      [14.5, -64, -0.6, '#4f8a86'],
    ] as const) {
      const w = 3.6;
      const h = 4.4;
      const l = 4.4;
      const geo = new THREE.BufferGeometry();
      // prettier-ignore
      geo.setAttribute('position', new THREE.Float32BufferAttribute([
        -w, 0, l,  0, h, l,  0, h, -l,   -w, 0, l,  0, h, -l,  -w, 0, -l,
         w, 0, l,  0, h, -l, 0, h, l,     w, 0, l,  w, 0, -l,   0, h, -l,
        -w, 0, -l, 0, h, -l, w, 0, -l,
        -w, 0, l, -0.9, 0, l, 0, h, l,    0.9, 0, l, w, 0, l,   0, h, l,
      ], 3));
      geo.computeVertexNormals();
      const tent = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.1 }),
      );
      tent.position.set(x, 0, z);
      tent.rotation.y = turn;
      this.group.add(tent);
    }
  }

  private addLanterns(count: number, glowTexture: THREE.Texture) {
    const wood = new THREE.MeshStandardMaterial({ color: '#76553a', roughness: 0.9 });
    const iron = new THREE.MeshStandardMaterial({ color: '#2b2f31', roughness: 0.5, metalness: 0.6 });
    for (let i = 0; i < count; i++) {
      const z = lanternZ(i, count);
      const side = lanternSide(i);
      const x = trailX(z) + side * 3;
      const root = new THREE.Group();
      root.position.set(x, groundHeight(x, z), z);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 4.3, 7), wood);
      post.position.y = 2.1;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.14), wood);
      arm.position.set(-side * 0.5, 4, 0);
      root.add(post, arm);

      const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.35, 0.95, 0.12),
        [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: numberBoard(i + 1), roughness: 0.8 }), wood],
      );
      board.position.set(0, 2.35, 0.2);
      root.add(board);

      const swing = new THREE.Group();
      swing.position.set(-side * 1.02, 3.95, 0);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.28, 6), iron);
      cap.position.y = -0.36;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 6), iron);
      base.position.y = -1.06;
      const lamp = new THREE.MeshStandardMaterial({ color: '#c98f4a', emissive: '#ff9d3c', emissiveIntensity: 0.05, roughness: 0.4 });
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.56, 6), lamp);
      glass.position.y = -0.76;
      const glow = sprite(glowTexture, '#ff9a3f', 4.6, 0);
      glow.position.y = -0.76;
      swing.add(cap, base, glass, glow);
      root.add(swing);

      this.lamps.push(lamp);
      this.glows.push(glow);
      this.group.add(root);
      this.lanterns.push({ position: root.position.clone(), root, object: swing });
    }
  }
}

/** A copy in main memory: canvases are empty after the graphics chip has restarted, and three.js loads its textures again. */
export function textureOf(g: CanvasRenderingContext2D) {
  const t = new THREE.Texture(g.getImageData(0, 0, g.canvas.width, g.canvas.height));
  t.needsUpdate = true;
  return t;
}

export function makeGlow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.42)');
  r.addColorStop(0.6, 'rgba(255,255,255,0.09)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return textureOf(g);
}

function sprite(map: THREE.Texture, color: string, size: number, opacity: number) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  s.scale.setScalar(size);
  return s;
}

function moonFace() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.arc(128, 128, 124, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = '#dcd8c6';
  g.fillRect(0, 0, 256, 256);
  const rnd = random(9);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = `rgba(150,148,136,${0.1 + rnd() * 0.18})`;
    g.beginPath();
    g.ellipse(rnd() * 256, rnd() * 256, 8 + rnd() * 34, 8 + rnd() * 26, rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  const t = textureOf(g);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function numberBoard(n: number) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 180;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a3921';
  g.fillRect(0, 0, 256, 180);
  g.strokeStyle = '#f3e6c8';
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(14, 14, 228, 152, 22);
  g.stroke();
  g.fillStyle = '#f3e6c8';
  g.font = '700 118px "National Park Variable", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 128, 97);
  const t = textureOf(g);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
