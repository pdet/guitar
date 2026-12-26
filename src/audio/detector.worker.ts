import { Detector } from './detector';

/** `sent`: the wall clock, which is the same everywhere. */
export type ToWorker =
  | { type: 'start'; sampleRate: number; port: MessagePort }
  | { type: 'check'; phase: 'begin'; outputDelay: number; sent: number }
  | { type: 'check'; phase: 'end'; sent: number };

/** Sound that waited longer than this (ms) is late. On a busy computer it piles up. */
const LATE = 1000;
/** After so long the detector will not catch up soon: it passes over what is waiting ... */
const PATIENCE = 3000;
/** ... and goes on with what is played now. */
const FRESH = 100;

const post = self as unknown as { postMessage(message: unknown): void };
let detector: Detector | null = null;
let roomChanged = false;
let lateSince = 0;
let skipping = false;
/** Sound checks that begin or end once the sound of that moment is reached. */
const checks: Extract<ToWorker, { type: 'check' }>[] = [];

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const message = e.data;
  if (message.type === 'check') {
    checks.push(message);
    return;
  }
  detector = new Detector(message.sampleRate);
  message.port.onmessage = (m: MessageEvent<{ mic: Float32Array; own: Float32Array; start: number; sent?: number }>) => {
    // An older worklet, still in the browser's cache, does not say when.
    const { mic, own, start, sent = Date.now() } = m.data;
    while (checks[0] && checks[0].sent <= sent) {
      const check = checks.shift()!;
      if (check.phase === 'begin') detector!.beginSoundCheck(check.outputDelay);
      else post.postMessage({ type: 'checked', result: detector!.endSoundCheck() });
    }
    const now = Date.now();
    lateSince = now - sent < LATE ? 0 : lateSince || now;
    skipping = skipping ? now - sent > FRESH : lateSince > 0 && now - lateSince > PATIENCE;
    if (skipping) return detector!.skip(mic, start, own);
    for (const event of detector!.push(mic, start, own)) post.postMessage(event);
    if (detector!.roomChanged !== roomChanged) {
      roomChanged = detector!.roomChanged;
      if (roomChanged) post.postMessage({ type: 'room-changed' });
    }
  };
};
