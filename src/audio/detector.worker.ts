import { Detector } from './detector';

export type ToWorker =
  | { type: 'start'; sampleRate: number; outputDelay: number; port: MessagePort }
  | { type: 'check'; phase: 'begin' | 'end' };

const post = self as unknown as { postMessage(message: unknown): void };
let detector: Detector | null = null;
let roomChanged = false;

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const message = e.data;
  if (message.type === 'check') {
    if (message.phase === 'begin') detector?.beginSoundCheck();
    else if (detector) post.postMessage({ type: 'checked', result: detector.endSoundCheck() });
    return;
  }
  detector = new Detector(message.sampleRate, message.outputDelay);
  message.port.onmessage = (m: MessageEvent<{ mic: Float32Array; own: Float32Array; start: number }>) => {
    for (const event of detector!.push(m.data.mic, m.data.start, m.data.own)) post.postMessage(event);
    if (detector!.roomChanged !== roomChanged) {
      roomChanged = detector!.roomChanged;
      if (roomChanged) post.postMessage({ type: 'room-changed' });
    }
  };
};
