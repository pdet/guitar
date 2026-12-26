import * as tf from '@tensorflow/tfjs-core';
import { loadGraphModel } from '@tensorflow/tfjs-converter';
import { MathBackendWebGL } from '@tensorflow/tfjs-backend-webgl';
import '@tensorflow/tfjs-backend-cpu';
import { FPS, HOP, MODEL_RATE } from './rates';

/**
 * Runs Basic Pitch, Spotify's open-source audio-to-notes model (Apache 2.0, see
 * public/basic-pitch/LICENSE), on this computer. Audio never leaves the browser.
 */
export { FPS, MODEL_RATE };
export const KEYS = 88;
export const LOWEST_KEY = 21;

const WINDOW = 2 * MODEL_RATE - HOP;
/** The model is unsure near the edges of its two-second window, so these frames are dropped. */
const EDGE = 15;
const KEPT = 142;
/** Always send full batches: the graphics card recompiles, slowly, for every new size. */
const BATCH = 4;

export interface Roll {
  frames: number;
  /** How strongly each key sounds, frame by frame: `frames` rows of 88. */
  sounding: Float32Array;
  /** How likely each key was struck in that frame. */
  struck: Float32Array;
}

/**
 * Without the graphics card the model answers zeros, or never. An error thrown by an event ends the
 * whole worker (see library.ts), so that the next song gets a new one.
 */
const cardLost = () => {
  throw new Error('The browser lost the graphics card.');
};

export async function transcribe(audio: Float32Array, modelUrl: string, onProgress: (part: number) => void): Promise<Roll> {
  if (!(await tf.setBackend('webgl').catch(() => false))) await tf.setBackend('cpu');
  await tf.ready();
  const backend = tf.backend();
  if (backend instanceof MathBackendWebGL) backend.getGPGPUContext().gl.canvas.addEventListener('webglcontextlost', cardLost);
  const model = await loadGraphModel(modelUrl);
  const frames = Math.ceil(audio.length / HOP);
  const sounding = new Float32Array(frames * KEYS);
  const struck = new Float32Array(frames * KEYS);
  const windows = Math.ceil(frames / KEPT);

  for (let first = 0; first < windows; first += BATCH) {
    const count = Math.min(BATCH, windows - first);
    const input = new Float32Array(BATCH * WINDOW);
    for (let w = 0; w < count; w++) {
      const from = ((first + w) * KEPT - EDGE) * HOP;
      const start = Math.max(0, from);
      input.set(audio.subarray(start, Math.max(start, Math.min(audio.length, from + WINDOW))), w * WINDOW + start - from);
    }
    const [notes, onsets] = tf.tidy(() => model.execute(tf.tensor3d(input, [BATCH, WINDOW, 1]), ['Identity_1', 'Identity_2']) as tf.Tensor[]);
    const perWindow = notes!.shape[1]!;
    for (const [tensor, target] of [[notes!, sounding], [onsets!, struck]] as const) {
      const data = (await tensor.data()) as Float32Array;
      for (let w = 0; w < count; w++) {
        const row = (first + w) * KEPT;
        const n = Math.min(KEPT, frames - row, perWindow - EDGE);
        const from = (w * perWindow + EDGE) * KEYS;
        target.set(data.subarray(from, from + n * KEYS), row * KEYS);
      }
      tensor.dispose();
    }
    onProgress(Math.min(1, (first + count) / windows));
  }
  model.dispose();
  return { frames, sounding, struck };
}
