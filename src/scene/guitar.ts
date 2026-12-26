import * as THREE from 'three';
import type { GuitarView } from '../course/module1';
import { STRING_COLOR, STRING_NUMBERS, type StringNo } from '../music';
import { textureOf } from './world';

/** One unit is 10 cm. The neck points up +y; the bridge saddle is at y = 0. */
const SCALE = 6.5;
/** Of the camera, in degrees from top to bottom. */
export const FIELD_OF_VIEW = 50;
const NUT_Y = SCALE;
const TOP_Z = 0.5;
const BOARD_Z = 0.72;

const fretY = (n: number) => SCALE / 2 ** (n / 12);
const stringX = (s: StringNo, y: number) => (3.5 - s) * THREE.MathUtils.lerp(0.108, 0.074, y / SCALE);

type Part = NonNullable<GuitarView['labels']>[number];

const PART_NAME: Record<Part, string> = {
  headstock: 'Headstock',
  pegs: 'Tuning pegs',
  nut: 'Nut',
  neck: 'Neck',
  frets: 'Frets',
  soundhole: 'Sound hole',
  bridge: 'Bridge',
};

const ANCHORS: Record<Part, THREE.Vector3> = {
  headstock: new THREE.Vector3(0, 7.5, 0.7),
  pegs: new THREE.Vector3(0.72, 7.47, 0.62),
  nut: new THREE.Vector3(0.2, NUT_Y, 0.8),
  neck: new THREE.Vector3(0.24, 3.9, 0.75),
  frets: new THREE.Vector3(-0.2, fretY(4), 0.8),
  soundhole: new THREE.Vector3(0.42, 1.55, TOP_Z),
  bridge: new THREE.Vector3(0.7, -0.05, 0.65),
};

const FINGER_TIP = new THREE.SphereGeometry(0.043, 24, 16);

/** Everything is shrunk toward the camera so the model never dips into the ground behind it. */
const NEARER = 0.3;

/** Where the camera-space guitar sits for each view: position, rotation, size. */
const POSES: Record<GuitarView['focus'], { p: [number, number, number]; r: [number, number, number]; s: number }> = {
  whole: { p: [-0.7, -2.2, -11], r: [0.05, -0.32, -0.3], s: 0.76 },
  strings: { p: [0, -3.1, -11], r: [-0.2, -0.12, -0.05], s: 2.5 },
  headstock: { p: [0, -21.4, -11], r: [-0.1, -0.28, 0], s: 3.05 },
  frets: { p: [0, -26.6, -11], r: [-0.12, -0.2, 0], s: 4.55 },
};

/** A procedurally built acoustic guitar, shown beside the instruction cards. */
export class GuitarModel {
  readonly group = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly strings = new Map<StringNo, THREE.MeshStandardMaterial>();
  private readonly pegs = new Map<StringNo, THREE.MeshStandardMaterial>();
  private readonly fingers = new THREE.Group();
  private view: GuitarView = { focus: 'whole' };
  private shown = 0;
  private wanted = 0;
  private lefty = false;
  /** How far down the window the neck can be seen, from 0 to 1. A card covers the rest. */
  floor = 1;

  constructor() {
    this.build();
    this.model.add(this.fingers);
    this.group.add(this.model);
    this.group.scale.setScalar(NEARER);
    const key = new THREE.PointLight('#ffe0b8', 9.5, 12, 1.7);
    key.position.set(-5, 5, -3);
    const rim = new THREE.PointLight('#7fb4d6', 6, 12, 1.7);
    rim.position.set(7, 2, -7);
    this.group.add(key, rim);
    this.group.visible = false;
    this.apply(1);
  }

  show(view: GuitarView | null, lefty: boolean) {
    this.wanted = view ? 1 : 0;
    if (!view) return;
    this.lefty = lefty;
    this.view = view;
    for (const [s, m] of this.strings) {
      const on = view.strings?.includes(s) ?? false;
      m.color.set(on ? STRING_COLOR[s] : '#d9cba8');
      m.emissive.set(on ? STRING_COLOR[s] : '#000000');
      m.emissiveIntensity = on ? 0.55 : 0;
      const peg = this.pegs.get(s)!;
      const lit = on && view.focus === 'headstock';
      peg.color.set(lit ? STRING_COLOR[s] : '#f1e2bd');
      peg.emissive.set(lit ? STRING_COLOR[s] : '#000000');
      peg.emissiveIntensity = lit ? 0.5 : 0;
    }
    this.fingers.clear();
    for (const f of view.fingers ?? []) {
      const y = (fretY(f.fret) + fretY(f.fret - 1)) / 2 - (fretY(f.fret - 1) - fretY(f.fret)) * 0.16;
      const dot = new THREE.Mesh(
        FINGER_TIP,
        new THREE.MeshStandardMaterial({ color: STRING_COLOR[f.string], emissive: STRING_COLOR[f.string], emissiveIntensity: 0.55, roughness: 0.4 }),
      );
      dot.scale.z = 0.6;
      dot.position.set(stringX(f.string, y), y, BOARD_Z + 0.08);
      this.fingers.add(dot);
    }
  }

  update(dt: number, time: number) {
    this.shown += (this.wanted - this.shown) * Math.min(1, dt * 5);
    this.group.visible = this.shown > 0.01;
    if (!this.group.visible) return;
    this.apply(Math.min(1, dt * 4.5));
    const pulse = 1 + 0.12 * Math.sin(time * 4);
    for (const dot of this.fingers.children) dot.scale.set(pulse, pulse, 0.6);
    this.model.rotation.y += Math.sin(time * 0.6) * 0.0009;
  }

  /** Points on the model to label, in world space. */
  labelPoints(): { name: string; at: THREE.Vector3 }[] {
    const { labels = [], fret } = this.view;
    return labels.map((part) => {
      const at = ANCHORS[part].clone();
      const numbered = part === 'frets' && fret;
      if (numbered) at.y = fretY(fret);
      return { name: numbered ? `Fret ${fret}` : PART_NAME[part], at: this.model.localToWorld(at) };
    });
  }

  /** One point per lit string in the sound hole, which no card covers. In two rows, because the strings are close together on small screens. */
  stringPoints() {
    return (this.view.strings ?? []).map((string) => {
      const y = string % 2 ? 1.35 : 1.75;
      return { string, at: this.model.localToWorld(new THREE.Vector3(stringX(string, y), y, 0.8)) };
    });
  }

  fingerPoints() {
    return (this.view.fingers ?? []).map((f, i) => ({ finger: f, at: this.fingers.children[i]!.getWorldPosition(new THREE.Vector3()) }));
  }

  private apply(k: number) {
    const pose = POSES[this.view.focus];
    const flip = this.lefty ? -1 : 1;
    this.model.position.lerp(new THREE.Vector3(pose.p[0] * flip, pose.p[1] + this.raised() - (1 - this.shown) * 12, pose.p[2]), k);
    this.model.scale.lerp(new THREE.Vector3(pose.s * flip, pose.s, pose.s), k);
    this.model.rotation.x += (pose.r[0] - this.model.rotation.x) * k;
    this.model.rotation.y += (pose.r[1] * flip - this.model.rotation.y) * k;
    this.model.rotation.z += (pose.r[2] * flip - this.model.rotation.z) * k;
  }

  /** Slides the neck up until the lowest mark is in sight. */
  private raised() {
    const { focus, fret } = this.view;
    const { p, r, s } = POSES[focus];
    const marks = [...this.fingers.children.map((dot) => dot.position.y), ...(fret ? [fretY(fret)] : [])];
    if (focus !== 'frets' || !marks.length) return 0;
    const lowest = new THREE.Vector3(0, Math.min(...marks), BOARD_Z).multiplyScalar(s).applyEuler(new THREE.Euler(...r));
    const height = -(lowest.z + p[2]) * 2 * Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
    return Math.max(0, height * (0.5 - this.floor) - (lowest.y + p[1]));
  }

  private build() {
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      this.model.add(m);
      return m;
    };
    const std = (color: string, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const mahogany = std('#6a3520', 0.42);
    const rosewood = std('#3a2016', 0.6);
    const cream = std('#f1e2bd', 0.5);
    const steel = std('#bdb7a6', 0.5, 0.4);

    // Body.
    const right: [number, number][] = [
      [0, 2.95], [0.55, 2.98], [1.2, 2.72], [1.42, 2.2], [1.38, 1.72], [1.18, 1.25],
      [1.28, 0.72], [1.72, 0.18], [1.98, -0.5], [1.86, -1.22], [1.28, -1.78], [0.5, -1.98], [0, -2.0],
    ];
    const outline = [...right, ...right.slice(1, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
    const curve = new THREE.CatmullRomCurve3(outline.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
    const shape = new THREE.Shape(curve.getPoints(160).map((p) => new THREE.Vector2(p.x, p.y)));
    const hole = new THREE.Path();
    hole.absarc(0, 1.55, 0.5, 0, Math.PI * 2, true);
    const back = new THREE.ExtrudeGeometry(shape, { depth: 0.92, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
    add(back, mahogany, 0, 0, TOP_Z - 1.0);
    const topShape = shape.clone();
    topShape.holes.push(hole);
    const top = new THREE.ShapeGeometry(topShape, 40);
    add(top, new THREE.MeshStandardMaterial({ map: spruce(), roughness: 0.45 }), 0, 0, TOP_Z);
    add(new THREE.CircleGeometry(0.5, 48), std('#0c0705', 1), 0, 1.55, TOP_Z - 0.025);

    // Binding, rosette, pickguard.
    const edge = new THREE.CatmullRomCurve3(curve.getPoints(160).slice(0, -1), true);
    add(new THREE.TubeGeometry(edge, 200, 0.045, 6, true), cream, 0, 0, TOP_Z - 0.01);
    for (const [r, w, c] of [[0.57, 0.022, '#2a1710'], [0.64, 0.03, '#7d3f24'], [0.71, 0.018, '#2a1710']] as const) {
      add(new THREE.RingGeometry(r - w, r + w, 64), std(c, 0.5), 0, 1.55, TOP_Z + 0.006);
    }
    const guard = new THREE.Shape();
    guard.moveTo(0.42, 1.98);
    guard.bezierCurveTo(1.0, 1.9, 0.92, 1.2, 1.22, 0.72);
    guard.bezierCurveTo(1.25, 0.42, 0.72, 0.42, 0.52, 0.78);
    guard.bezierCurveTo(0.42, 0.95, 0.5, 1.02, 0.62, 1.12);
    guard.bezierCurveTo(0.86, 1.4, 0.76, 1.85, 0.42, 1.98);
    add(new THREE.ShapeGeometry(guard, 20), std('#2b1510', 0.22), 0, 0, TOP_Z + 0.01);

    // Bridge, saddle and pins.
    add(new THREE.BoxGeometry(1.75, 0.34, 0.12), rosewood, 0, -0.08, TOP_Z + 0.06);
    add(new THREE.BoxGeometry(0.8, 0.04, 0.12), cream, 0, 0, TOP_Z + 0.15);

    // Neck, fretboard, frets, dots.
    const neckLength = NUT_Y - 2.3;
    const neck = add(new THREE.CylinderGeometry(0.25, 0.31, neckLength, 20, 1, false, Math.PI / 2, Math.PI), mahogany, 0, 2.3 + neckLength / 2, BOARD_Z - 0.09);
    neck.scale.z = 0.7;
    const boardBottom = fretY(20) + 0.02;
    const board = new THREE.Shape();
    board.moveTo(-0.29, boardBottom);
    board.lineTo(0.29, boardBottom);
    board.lineTo(0.235, NUT_Y);
    board.lineTo(-0.235, NUT_Y);
    add(new THREE.ExtrudeGeometry(board, { depth: 0.09, bevelEnabled: false }), rosewood, 0, 0, BOARD_Z - 0.09);
    for (let n = 1; n <= 19; n++) {
      const y = fretY(n);
      const fret = add(new THREE.CylinderGeometry(0.014, 0.014, THREE.MathUtils.lerp(0.58, 0.47, y / SCALE), 8), steel, 0, y, BOARD_Z + 0.004);
      fret.rotation.z = Math.PI / 2;
    }
    for (const n of [3, 5, 7, 9, 12, 15]) {
      const y = (fretY(n) + fretY(n - 1)) / 2;
      for (const x of n === 12 ? [-0.11, 0.11] : [0]) add(new THREE.CircleGeometry(0.035, 20), cream, x, y, BOARD_Z + 0.003);
    }
    add(new THREE.BoxGeometry(0.47, 0.05, 0.13), cream, 0, NUT_Y + 0.02, BOARD_Z - 0.03);

    // Headstock and tuning pegs.
    const head = new THREE.Shape();
    head.moveTo(-0.235, NUT_Y);
    head.lineTo(0.235, NUT_Y);
    head.bezierCurveTo(0.26, 6.75, 0.36, 6.78, 0.36, 6.95);
    head.lineTo(0.4, 8.2);
    head.bezierCurveTo(0.2, 8.38, 0.12, 8.26, 0, 8.26);
    head.bezierCurveTo(-0.12, 8.26, -0.2, 8.38, -0.4, 8.2);
    head.lineTo(-0.36, 6.95);
    head.bezierCurveTo(-0.36, 6.78, -0.26, 6.75, -0.235, NUT_Y);
    add(new THREE.ExtrudeGeometry(head, { depth: 0.14, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), rosewood, 0, 0, BOARD_Z - 0.2);

    // Strings: bridge to nut, then on to their own peg.
    const pegOrder: Record<StringNo, [number, number]> = { 6: [-1, 0], 5: [-1, 1], 4: [-1, 2], 3: [1, 2], 2: [1, 1], 1: [1, 0] };
    for (const s of STRING_NUMBERS) {
      const mat = new THREE.MeshStandardMaterial({ color: '#d9cba8', roughness: 0.6, metalness: 0.25 });
      this.strings.set(s, mat);
      const radius = 0.006 + s * 0.0021;
      const [side, row] = pegOrder[s];
      const pegY = 7.05 + row * 0.42;
      const postX = side * 0.24;
      const z = BOARD_Z + 0.045;
      const line = (a: THREE.Vector3, b: THREE.Vector3) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), 6), mat);
        m.position.copy(a).add(b).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        this.model.add(m);
      };
      const atNut = new THREE.Vector3(stringX(s, NUT_Y), NUT_Y, z);
      line(new THREE.Vector3(stringX(s, 0), 0, TOP_Z + 0.22), atNut);
      line(atNut, new THREE.Vector3(postX, pegY, BOARD_Z - 0.01));
      add(new THREE.SphereGeometry(0.03, 10, 8), cream, stringX(s, 0), -0.13, TOP_Z + 0.13);

      const post = add(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 12), steel, postX, pegY, BOARD_Z - 0.01);
      post.rotation.x = Math.PI / 2;
      const shaft = add(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 8), steel, side * 0.48, pegY, BOARD_Z - 0.14);
      shaft.rotation.z = Math.PI / 2;
      const pegMaterial = std('#f1e2bd');
      this.pegs.set(s, pegMaterial);
      const button = add(new THREE.SphereGeometry(0.1, 18, 12), pegMaterial, side * 0.66, pegY, BOARD_Z - 0.14);
      button.scale.set(1, 0.8, 0.45);
    }
  }
}

function spruce() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#dca463';
  g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 2 + Math.random() * 4) {
    g.strokeStyle = `rgba(120,66,24,${0.06 + Math.random() * 0.16})`;
    g.lineWidth = 0.6 + Math.random();
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + (Math.random() - 0.5) * 4, 512);
    g.stroke();
  }
  const t = textureOf(g);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // Shape UVs are in model units; fit the grain across the body.
  t.repeat.set(0.25, 0.25);
  return t;
}
