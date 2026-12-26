import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { alignLyrics, peaks, type Peak } from './align';
import type { LyricLine } from './lyrics';

export interface SyncRequest { audio: Float32Array; lines: LyricLine[]; model: string }
export type SyncResponse = { progress: number } | { lines: LyricLine[] | null } | { error: string };

const send = (message: SyncResponse) => self.postMessage(message);
const rate = 16000;

self.onmessage = async ({ data }: MessageEvent<SyncRequest>) => {
  const { audio, lines, model } = data;
  try {
    env.wasm.numThreads = 1;
    env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
    const response = await fetch(model);
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
      send({ error: 'The local English voice model is missing. See the setup instructions in README.md.' });
      return;
    }
    const session = await InferenceSession.create(await response.arrayBuffer(), { executionProviders: ['wasm'] });
    const heard: Peak[] = [];
    // Give each chunk a second of context on both sides, then discard the overlaps.
    for (let from = 0; from < audio.length; from += 12 * rate) {
      const start = Math.max(0, from - rate);
      const to = Math.min(audio.length, from + 12 * rate);
      const part = audio.slice(start, to + rate);
      const mean = part.reduce((a, x) => a + x, 0) / part.length;
      const scale = Math.sqrt(part.reduce((a, x) => a + (x - mean) ** 2, 0) / part.length + 1e-7);
      if (scale > 0.0005) {
        for (let i = 0; i < part.length; i++) part[i] = (part[i]! - mean) / scale;
        const output = await session.run({ input_values: new Tensor('float32', part, [1, part.length]) });
        heard.push(...peaks(output.logits!.data as Float32Array, start / rate, from / rate, to / rate));
      }
      send({ progress: to / audio.length });
    }
    send({ lines: alignLyrics(lines, heard, audio.length / rate) });
  } catch (error) {
    console.error('Lyric timing:', error);
    send({ error: 'Could not analyze this recording. Your existing times are unchanged.' });
  }
};
