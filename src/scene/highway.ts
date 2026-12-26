import * as THREE from 'three';
import type { ChartNote, Technique } from '../course/chart';
import { STRING_COLOR, STRING_NAME, STRING_NUMBERS, type StringNo } from '../music';
import { makeGlow, textureOf } from './world';

const LANE = 1.36;
const LENGTH = 46;
const UNITS_PER_BEAT = 5.2;
const NEAR = 2.6;
const HALF_WIDTH = LANE * 3.35;
const TECHNIQUE_MARK: Record<Technique, string> = { hammer: 'hammer', pull: 'pull', slide: 'slide', harmonic: 'touch' };

interface Gem {
  note: ChartNote;
  root: THREE.Group;
  tail: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null;
  body: THREE.Mesh;
  state: 'pending' | 'hit' | 'missed';
}

interface Lane {
  wire: THREE.ShaderMaterial;
  ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  flash: THREE.Sprite;
  color: THREE.Color;
  shake: number;
  glow: number;
}

interface Spark {
  life: number;
  velocity: THREE.Vector3;
}

const WIRE_VERT = /* glsl */ `
uniform float uShake, uTime, uSeed;
varying float vZ;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vZ = w.z;
  float reach = exp(w.z * 0.06) * smoothstep(${NEAR.toFixed(1)}, 0.0, abs(w.z) * 0.05);
  w.x += uShake * 0.10 * reach * sin(w.z * 1.7 + uSeed) * sin(uTime * 95.0 + uSeed);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WIRE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uBright;
varying float vZ;
void main() {
  float fade = smoothstep(-${LENGTH.toFixed(1)}, -${(LENGTH * 0.55).toFixed(1)}, vZ);
  gl_FragColor = vec4(uColor * uBright, fade);
}`;
const TAIL_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uBright, uTime;
varying vec2 vUv;
varying float vZ;
void main() {
  float edge = smoothstep(0.5, 0.18, abs(vUv.x - 0.5));
  float fade = smoothstep(-${LENGTH.toFixed(1)}, -${(LENGTH * 0.6).toFixed(1)}, vZ) * (1.0 - vUv.y * 0.55);
  float past = step(vZ, 0.0);
  float pulse = 1.0 + 0.35 * (uBright - 1.0) * sin(vZ * 3.0 + uTime * 16.0);
  gl_FragColor = vec4(uColor * uBright * pulse, edge * fade * past * 0.75);
}`;
const TAIL_VERT = /* glsl */ `
varying vec2 vUv;
varying float vZ;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vZ = w.z;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** The giant guitar neck that carries notes from the fire to the player. */
export class Highway {
  readonly group = new THREE.Group();
  private readonly notesRoot = new THREE.Group();
  private readonly lanes = new Map<StringNo, Lane>();
  private readonly gems: Gem[] = [];
  private readonly bars: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly pick = pickGeometry();
  private readonly facePlane = new THREE.PlaneGeometry(0.98, 0.98);
  private readonly faces = new Map<string, THREE.MeshBasicMaterial>();
  private readonly bodies = new Map<StringNo, THREE.MeshStandardMaterial>();
  private readonly glowTexture = makeGlow();
  private readonly sparks: { points: THREE.Points; positions: Float32Array; colors: Float32Array; list: Spark[] };
  private nextSpark = 0;
  private meter = 4;
  private pulses: { beat: number; strong: boolean }[] | null = null;
  private readonly labels = new Map<string, THREE.MeshBasicMaterial>();
  private readonly rails = new THREE.MeshBasicMaterial({ color: '#cbb78c', transparent: true, vertexColors: true });
  private readonly railPlain = new THREE.Color('#cbb78c');
  private readonly railLit = new THREE.Color('#5cf0a8');
  /** 0..1: the edges of the neck take on the aurora's glow. */
  charge = 0;
  private lefty = false;
  private shown = 0;
  private wanted = 0;
  private time = 0;

  constructor() {
    this.group.position.y = 0.9;
    this.addNeck();
    for (const s of STRING_NUMBERS) this.addLane(s);
    for (let i = 0; i < 14; i++) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(HALF_WIDTH * 2 - 0.1, 0.07, 0.1),
        new THREE.MeshBasicMaterial({ color: '#b9a57c', transparent: true }),
      );
      this.bars.push(bar);
      this.group.add(bar);
    }
    this.sparks = this.addSparks(280);
    this.group.add(this.notesRoot);
    this.group.visible = false;
  }

  show(on: boolean) {
    this.wanted = on ? 1 : 0;
  }

  setLefty(lefty: boolean) {
    this.lefty = lefty;
    for (const s of STRING_NUMBERS) {
      const lane = this.lanes.get(s)!;
      lane.ring.parent!.position.x = this.laneX(s);
    }
  }

  private laneX(s: StringNo) {
    return (3.5 - s) * LANE * (this.lefty ? -1 : 1);
  }

  /** Lay out a chart. Strings it does not use are dimmed. */
  /** `pulses` lists the beats of a recording, which are never quite even; otherwise there is one per beat. */
  load(notes: readonly ChartNote[], { meter = 4, pulses }: { meter?: number; pulses?: { beat: number; strong: boolean }[] } = {}) {
    this.clear();
    this.meter = meter;
    this.pulses = pulses ?? null;
    const used = new Set(notes.flatMap((n) => (n.shape ?? [n]).map((p) => p.string)));
    for (const [s, lane] of this.lanes) {
      const on = used.has(s);
      lane.wire.uniforms.uBright!.value = on ? 0.95 : 0.2;
      lane.ring.material.opacity = on ? 0.95 : 0.16;
      (lane.ring.parent!.getObjectByName('name') as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = on ? 0.95 : 0.25;
    }
    notes.forEach((note, i) => {
      const before = notes[i - 1];
      this.gems.push(note.shape ? this.addChord(note, !before || note.chord !== before.chord || note.beat - before.beat > 4) : this.addGem(note));
    });
  }

  clear() {
    for (const g of this.gems) {
      this.notesRoot.remove(g.root);
      g.tail?.geometry.dispose();
      g.tail?.material.dispose();
    }
    this.gems.length = 0;
  }

  hit(id: number, strength = 1) {
    const gem = this.gems[id];
    if (!gem) return;
    gem.state = 'hit';
    gem.body.visible = false;
    if (gem.tail) gem.tail.material.uniforms.uBright!.value = 1.9;
    const strings = (gem.note.shape ?? [gem.note]).map((p) => p.string);
    for (const string of strings) {
      const lane = this.lanes.get(string)!;
      lane.shake = 1;
      lane.glow = 1;
      this.burst(string, Math.round((16 + 22 * strength) / Math.sqrt(strings.length)));
    }
  }

  miss(id: number) {
    const gem = this.gems[id];
    if (!gem) return;
    gem.state = 'missed';
    gem.body.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = this.missedMaterial;
    });
    if (gem.tail) gem.tail.material.uniforms.uBright!.value = 0.15;
  }

  private readonly missedMaterial = new THREE.MeshStandardMaterial({ color: '#4a5358', roughness: 0.9, transparent: true, opacity: 0.55 });

  update(dt: number, beat: number) {
    this.time += dt;
    this.shown += (this.wanted - this.shown) * Math.min(1, dt * 4.5);
    this.group.visible = this.shown > 0.01;
    if (!this.group.visible) return;
    this.group.position.y = 0.9 - (1 - this.shown) * 5;

    for (const gem of this.gems) {
      const z = (beat - gem.note.beat) * UNITS_PER_BEAT;
      const end = z - (gem.note.beats - 0.25) * UNITS_PER_BEAT;
      gem.root.visible = z > -LENGTH && (gem.state === 'hit' ? end < 0 : z < 6);
      if (!gem.root.visible) continue;
      gem.root.position.set(gem.note.shape ? 0 : this.laneX(gem.note.string), 0, z);
      // Gems rise out of the glow at the far end instead of popping in.
      const appear = THREE.MathUtils.smoothstep(z, -LENGTH, -LENGTH + 9);
      gem.body.scale.setScalar(Math.max(0.001, appear));
      if (gem.state === 'missed') gem.body.position.y = 0.32 - Math.max(0, z) * 0.12;
      if (gem.tail) gem.tail.material.uniforms.uTime!.value = this.time;
    }

    const first = this.pulses ? Math.max(0, this.pulses.findIndex((p) => p.beat > beat - 0.5)) : Math.ceil(beat - 0.5);
    this.bars.forEach((bar, i) => {
      const pulse = this.pulses?.[first + i];
      const b = this.pulses ? (pulse?.beat ?? Infinity) : first + i;
      const z = (beat - b) * UNITS_PER_BEAT;
      const strong = pulse ? pulse.strong : ((b % this.meter) + this.meter) % this.meter === 0;
      bar.visible = z > -LENGTH && z < 0.15;
      if (!bar.visible) return;
      bar.position.set(0, 0.03, z);
      bar.scale.set(1, strong ? 1.3 : 0.7, strong ? 1.5 : 0.7);
      bar.material.opacity = (strong ? 0.95 : 0.4) * THREE.MathUtils.smoothstep(z, -LENGTH, -LENGTH * 0.55);
    });

    for (const [s, lane] of this.lanes) {
      lane.shake *= Math.exp(-dt * 3.2);
      lane.glow *= Math.exp(-dt * 5);
      lane.wire.uniforms.uTime!.value = this.time;
      lane.wire.uniforms.uShake!.value = lane.shake;
      lane.flash.material.opacity = lane.glow * 0.9;
      lane.flash.scale.setScalar(2.2 + (1 - lane.glow) * 1.8);
      lane.ring.scale.setScalar(1 + lane.glow * 0.22);
      lane.wire.uniforms.uSeed!.value = s;
    }
    const pulse = this.charge * (0.85 + 0.35 * Math.sin(this.time * 5));
    this.rails.color.copy(this.railPlain).lerp(this.railLit, Math.min(1, pulse)).multiplyScalar(1 + 0.7 * pulse);
    this.updateSparks(dt);
  }

  private addNeck() {
    const geo = new THREE.PlaneGeometry(HALF_WIDTH * 2, LENGTH + NEAR, 1, 40);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, (NEAR - LENGTH) / 2);
    fadeAlpha(geo);
    // Unlit, so the fire behind it never washes out the notes.
    const wood = new THREE.MeshBasicMaterial({ map: rosewood(), color: '#a08a80', transparent: true, vertexColors: true });
    const board = new THREE.Mesh(geo, wood);
    board.renderOrder = 1;
    this.group.add(board);

    // Cream binding along both edges, like on a real neck.
    for (const side of [-1, 1]) {
      const rail = new THREE.BoxGeometry(0.17, 0.2, LENGTH + NEAR, 1, 1, 40);
      rail.translate(side * (HALF_WIDTH + 0.06), 0, (NEAR - LENGTH) / 2);
      fadeAlpha(rail);
      this.group.add(new THREE.Mesh(rail, this.rails));
    }
    // The strike line: a bone saddle.
    const saddle = new THREE.Mesh(
      new THREE.BoxGeometry(HALF_WIDTH * 2 + 0.3, 0.1, 0.2),
      new THREE.MeshBasicMaterial({ color: '#f3e3bd' }),
    );
    saddle.position.set(0, 0.05, 0);
    this.group.add(saddle);
  }

  private addLane(s: StringNo) {
    const color = new THREE.Color(STRING_COLOR[s]);
    const root = new THREE.Group();
    root.position.x = this.laneX(s);
    const radius = 0.022 + s * 0.007;
    const wireGeo = new THREE.CylinderGeometry(radius, radius, LENGTH + NEAR, 6, 90);
    wireGeo.rotateX(Math.PI / 2);
    wireGeo.translate(0, 0.16, (NEAR - LENGTH) / 2);
    const wire = new THREE.ShaderMaterial({
      vertexShader: WIRE_VERT,
      fragmentShader: WIRE_FRAG,
      uniforms: { uColor: { value: color.clone().lerp(new THREE.Color('#e8dcc0'), 0.12) }, uBright: { value: 0.9 }, uShake: { value: 0 }, uTime: { value: 0 }, uSeed: { value: s } },
      transparent: true,
    });
    const wireMesh = new THREE.Mesh(wireGeo, wire);
    wireMesh.renderOrder = 2;

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.06, 10, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.2;
    ring.renderOrder = 3;

    const flash = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.glowTexture, color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }),
    );
    flash.position.y = 0.4;
    flash.renderOrder = 6;

    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({ map: textTexture(STRING_NAME[s], STRING_COLOR[s], 74), transparent: true, depthWrite: false }),
    );
    label.name = 'name';
    label.rotation.x = -Math.PI / 2 + 0.5;
    label.position.set(0, 0.32, 1.5);
    label.renderOrder = 4;

    root.add(wireMesh, ring, flash, label);
    this.group.add(root);
    this.lanes.set(s, { wire, ring, flash, color, shake: 0, glow: 0 });
    this.bodies.set(
      s,
      new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.35), roughness: 0.4, emissive: color, emissiveIntensity: 0.62 }),
    );
  }

  private addGem(note: ChartNote): Gem {
    const root = new THREE.Group();
    const body = new THREE.Group() as unknown as THREE.Mesh;
    const pick = new THREE.Mesh(this.pick, this.bodies.get(note.string)!);
    const face = new THREE.Mesh(this.facePlane, this.face(note));
    face.rotation.x = -Math.PI / 2;
    face.position.set(0, 0.2, -0.03);
    face.renderOrder = 5;
    body.add(pick, face);
    body.position.y = 0.32;
    body.rotation.x = 0.32;
    root.add(body);
    root.scale.setScalar(1.18);

    const mark = [note.label ?? '', note.technique ? TECHNIQUE_MARK[note.technique] : ''].filter(Boolean).join(' ');
    if (mark) {
      const label = new THREE.Mesh(this.labelPlane, this.label(mark, false));
      if (note.label) {
        label.position.set(0, 1.05, -0.4);
        label.rotation.x = -0.25;
        label.scale.setScalar(0.9);
      } else {
        // Lying beside the pick, toward the middle of the neck: standing above it, the word would cover the number of the next note.
        label.position.set(this.laneX(note.string) > 0 ? -1.75 : 1.75, 0.2, 0);
        label.rotation.x = -1;
        label.scale.setScalar(0.62);
      }
      label.renderOrder = 7;
      body.add(label);
    }

    let tail: Gem['tail'] = null;
    if (note.beats >= 1.5) {
      const length = ((note.beats - 0.3) * UNITS_PER_BEAT) / 1.18;
      const geo = new THREE.PlaneGeometry(0.42, length);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0.14, -length / 2);
      tail = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
          vertexShader: TAIL_VERT,
          fragmentShader: TAIL_FRAG,
          uniforms: { uColor: { value: this.lanes.get(note.string)!.color }, uBright: { value: 0.8 }, uTime: { value: 0 } },
          transparent: true,
          depthWrite: false,
        }),
      );
      tail.renderOrder = 2;
      root.add(tail);
    }
    root.visible = false;
    this.notesRoot.add(root);
    return { note, root, tail, body, state: 'pending' };
  }

  /** A strum: one bar across all strings that sound, with a pick on each. */
  private addChord(note: ChartNote, named: boolean): Gem {
    const root = new THREE.Group();
    const body = new THREE.Group() as unknown as THREE.Mesh;
    const xs = note.shape!.map((p) => this.laneX(p.string));
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const bar = new THREE.Mesh(this.plank, this.plankMaterial);
    bar.scale.set(right - left + 1.1, 1, 1);
    bar.position.set((left + right) / 2, -0.06, 0);
    bar.renderOrder = 3;
    body.add(bar);
    for (const p of note.shape!) {
      const pick = new THREE.Mesh(this.pick, this.bodies.get(p.string)!);
      const face = new THREE.Mesh(this.facePlane, this.face(p));
      face.rotation.x = -Math.PI / 2;
      face.position.set(0, 0.2, -0.03);
      face.renderOrder = 5;
      const one = new THREE.Group();
      one.add(pick, face);
      one.position.x = this.laneX(p.string);
      one.scale.setScalar(0.86);
      body.add(one);
    }
    const title = note.together ? (note.label ?? '') : named ? note.chord! : '';
    if (title || note.up) {
      const label = new THREE.Mesh(this.labelPlane, this.label(title, note.up ?? false));
      label.position.set((left + right) / 2, 1.25, -0.5);
      if (!title) {
        // Just an arrow: small and beside the strings, clear of the chord names.
        label.scale.setScalar(0.6);
        label.position.set(right + 1.05, 0.45, 0);
      }
      label.rotation.x = -0.25;
      label.renderOrder = 7;
      body.add(label);
    }
    body.position.y = 0.32;
    root.add(body);
    root.visible = false;
    this.notesRoot.add(root);
    return { note, root, tail: null, body, state: 'pending' };
  }

  private readonly plank = new THREE.BoxGeometry(1, 0.1, 0.5);
  private readonly plankMaterial = new THREE.MeshBasicMaterial({ color: '#f3e3bd', transparent: true, opacity: 0.55, depthWrite: false });
  private readonly labelPlane = new THREE.PlaneGeometry(3.6, 1.8);

  private label(name: string, up: boolean) {
    const text = `${name}${up ? (name ? ' ↑' : '↑') : ''}`;
    let m = this.labels.get(text);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ map: wideText(text), transparent: true, depthWrite: false });
      this.labels.set(text, m);
    }
    return m;
  }

  private face(note: { fret: number }) {
    const key = String(note.fret);
    let m = this.faces.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ map: textTexture(key, '#1c130c', 88), transparent: true, depthWrite: false });
      this.faces.set(key, m);
    }
    return m;
  }

  private addSparks(count: number) {
    const positions = new Float32Array(count * 3).fill(-999);
    const colors = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ map: this.glowTexture, size: 0.34, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    points.frustumCulled = false;
    points.renderOrder = 7;
    this.group.add(points);
    return { points, positions, colors, list: Array.from({ length: count }, () => ({ life: 0, velocity: new THREE.Vector3() })) };
  }

  private burst(s: StringNo, count: number) {
    const x = this.laneX(s);
    const base = this.lanes.get(s)!.color;
    const warm = new THREE.Color('#ffd9a0');
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const k = this.nextSpark++ % this.sparks.list.length;
      const spark = this.sparks.list[k]!;
      spark.life = 0.45 + Math.random() * 0.5;
      const a = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 3.5;
      spark.velocity.set(Math.cos(a) * speed * 0.7, 3 + Math.random() * 5.5, Math.sin(a) * speed * 0.7);
      this.sparks.positions.set([x + Math.cos(a) * 0.35, 0.35, Math.sin(a) * 0.35], k * 3);
      c.copy(base).lerp(warm, Math.random() * 0.7).toArray(this.sparks.colors, k * 3);
    }
  }

  private updateSparks(dt: number) {
    const { list, positions, colors, points } = this.sparks;
    list.forEach((s, i) => {
      if (s.life <= 0) return;
      s.life -= dt;
      s.velocity.y -= 13 * dt;
      positions[i * 3]! += s.velocity.x * dt;
      positions[i * 3 + 1]! += s.velocity.y * dt;
      positions[i * 3 + 2]! += s.velocity.z * dt;
      const fade = Math.exp(-dt * 2.4);
      for (let c = 0; c < 3; c++) colors[i * 3 + c]! *= fade;
      if (s.life <= 0) positions[i * 3 + 1] = -999;
    });
    points.geometry.attributes.position!.needsUpdate = true;
    points.geometry.attributes.color!.needsUpdate = true;
  }
}

/** Vertex alpha: opaque near the player, dissolving toward the fire. */
function fadeAlpha(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position!;
  const colors = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    colors.set([1, 1, 1, THREE.MathUtils.smoothstep(pos.getZ(i), -LENGTH, -LENGTH * 0.6)], i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
}

/** A guitar pick lying flat, tip toward the player. */
function pickGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.6);
  s.bezierCurveTo(0.16, -0.6, 0.24, -0.46, 0.36, -0.2);
  s.bezierCurveTo(0.5, 0.08, 0.62, 0.3, 0.46, 0.44);
  s.bezierCurveTo(0.3, 0.56, -0.3, 0.56, -0.46, 0.44);
  s.bezierCurveTo(-0.62, 0.3, -0.5, 0.08, -0.36, -0.2);
  s.bezierCurveTo(-0.24, -0.46, -0.16, -0.6, 0, -0.6);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4, curveSegments: 14 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function textTexture(text: string, color: string, size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.font = `800 ${size}px "National Park Variable", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 69);
  const t = textureOf(g);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function rosewood() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a2a1a';
  g.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    g.strokeStyle = Math.random() < 0.6 ? `rgba(20,9,5,${0.12 + Math.random() * 0.3})` : `rgba(140,84,50,${0.08 + Math.random() * 0.16})`;
    g.lineWidth = 0.6 + Math.random() * 2.4;
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + (Math.random() - 0.5) * 26, 340, x + (Math.random() - 0.5) * 26, 680, x + (Math.random() - 0.5) * 12, 1024);
    g.stroke();
  }
  const t = textureOf(g);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  t.anisotropy = 8;
  return t;
}

/** Text on a plate twice as wide as high, for chord names. */
function wideText(value: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '800 170px "National Park Variable", sans-serif';
  g.lineWidth = 26;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(16, 20, 24, 0.85)';
  g.strokeText(value, 256, 136, 490);
  g.fillStyle = '#fff3d6';
  g.fillText(value, 256, 136, 490);
  const t = textureOf(g);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
