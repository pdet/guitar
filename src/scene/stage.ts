import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FIELD_OF_VIEW, GuitarModel } from './guitar';
import { Highway } from './highway';
import { FIRE_POSITION, trailShot, World } from './world';

export type Shot =
  | { kind: 'title' }
  | { kind: 'trail'; index: number }
  /** Down the neck. */
  | { kind: 'play' }
  /** The campfire alone. `ground` is how far down the screen it stands, from 0 to 1. */
  | { kind: 'camp'; ground: () => number };

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Renderer, camera and everything in the 3D scene. */
export class Stage {
  readonly world: World;
  readonly highway = new Highway();
  readonly guitar = new GuitarModel();
  /** Called every frame with elapsed seconds, before drawing. Returns the chart position in beats. */
  onFrame: (dt: number) => number = () => 0;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 900);
  private readonly composer: EffectComposer;
  private readonly look = new THREE.Vector3(0, 4, -40);
  private readonly wantPosition = new THREE.Vector3();
  private readonly wantLook = new THREE.Vector3();
  private shot: Shot = { kind: 'title' };
  private panel = 0;
  private card = false;
  private shift = 0;
  private wantShift = 0;
  private lift = 0;
  private wantLift = 0;
  private last = performance.now();
  private readonly start = performance.now();

  constructor(canvas: HTMLCanvasElement, lessonCount: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene.fog = new THREE.FogExp2('#0a1b22', 0.0085);
    this.world = new World(lessonCount);
    this.scene.add(this.world.group, this.highway.group, this.camera);
    this.camera.add(this.guitar.group);

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.5, 0.88));
    this.composer.addPass(new OutputPass());

    this.frameShot();
    this.camera.position.copy(this.wantPosition);
    this.look.copy(this.wantLook);
    addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /**
   * `panel` is the width in pixels covered by a card on the left; the view recentres beside it.
   * On narrow screens cards sit at the bottom instead, so the view moves up when `card` is set.
   */
  setShot(shot: Shot, panel = 0, card = false) {
    this.shot = shot;
    this.panel = panel;
    this.card = card;
    this.frameShot();
  }

  /** Keeps every mark on the guitar's neck above this line, given in CSS pixels. */
  neckAbove(y: number) {
    const air = 0.045; // a little more than half a mark
    this.guitar.floor = (y + this.wantLift) / innerHeight - air;
  }

  /** World point to CSS pixels. */
  project(point: THREE.Vector3) {
    const v = point.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  }

  private frameShot() {
    const p = this.wantPosition;
    const l = this.wantLook;
    const wide = innerWidth > 860;
    this.wantShift = this.panel / 2;
    // On a phone held sideways the row under the neck takes more than its quarter.
    const low = this.shot.kind === 'play' && innerHeight <= 500 ? 0.07 : 0;
    this.wantLift = innerHeight * (this.shot.kind === 'camp' ? 0.5 - this.shot.ground() : this.card && !wide ? 0.2 : low);
    // On narrow screens step back so the whole neck stays in view.
    const narrow = Math.max(0, 1.45 - innerWidth / innerHeight);
    if (this.shot.kind === 'play') {
      // Leaves the lower quarter of the screen free for the neck diagram.
      p.set(0, 7.2 + narrow * 5, 11 + narrow * 8);
      l.set(0, 0.55 - narrow * 1.5, -9);
    } else if (this.shot.kind === 'camp') {
      p.set(0, 3.6, -2);
      l.copy(FIRE_POSITION);
    } else if (this.shot.kind === 'trail') {
      const { eye, look } = trailShot(this.shot.index, this.world.lanterns.length);
      p.copy(eye);
      l.copy(look);
    } else {
      p.set(0, 3.2, -14);
      l.set(0, 8.2, -60);
    }
  }

  private resize() {
    // Not more points than a small graphics chip can draw sixty times a second.
    const ratio = Math.min(devicePixelRatio, 1.75, Math.max(1, Math.sqrt(2.6e6 / (innerWidth * innerHeight))));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.world.setPixelScale((innerHeight * ratio) / 900);
    this.frameShot();
  }

  private tick() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const time = (now - this.start) / 1000;

    const beat = this.onFrame(dt);
    const k = 1 - Math.exp(-dt * 2.6);
    this.camera.position.lerp(this.wantPosition, k);
    this.look.lerp(this.wantLook, k);
    this.shift += (this.wantShift - this.shift) * k;
    this.lift += (this.wantLift - this.lift) * k;
    this.camera.lookAt(this.look);
    if (!calm) {
      this.camera.rotateX(Math.sin(time * 0.43) * 0.0035);
      this.camera.rotateY(Math.sin(time * 0.31) * 0.005);
    }
    this.camera.setViewOffset(innerWidth, innerHeight, -this.shift, this.lift, innerWidth, innerHeight);
    this.camera.updateMatrixWorld();

    this.world.update(dt, time);
    this.highway.update(dt, beat);
    this.guitar.update(dt, time);
    this.composer.render(dt);
  }
}
