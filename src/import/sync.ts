import type { SyncRequest, SyncResponse } from './align.worker';
import type { LyricLine } from './lyrics';

/** Shared by imports and manual retries. Never send the recording to a server. */
export async function matchVocals(file: Blob, lines: LyricLine[], signal: AbortSignal, progress: (part: number) => void) {
  signal.throwIfAborted();
  const decoded = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
  signal.throwIfAborted();
  const audio = decoded.getChannelData(0).slice();
  if (decoded.numberOfChannels > 1) {
    const right = decoded.getChannelData(1);
    for (let i = 0; i < audio.length; i++) audio[i] = (audio[i]! + right[i]!) / 2;
  }
  const worker = new Worker(new URL('./align.worker.ts', import.meta.url), { type: 'module' });
  const model = new URL(import.meta.env.BASE_URL + 'english-ctc.onnx', location.href).href;
  try {
    return await new Promise<LyricLine[] | null>((resolve, reject) => {
      signal.addEventListener('abort', () => resolve(null), { once: true });
      worker.onerror = () => reject(new Error('The voice model could not start.'));
      worker.onmessage = ({ data }: MessageEvent<SyncResponse>) => {
        if ('progress' in data) progress(data.progress);
        else if ('error' in data) reject(new Error(data.error));
        else resolve(data.lines);
      };
      worker.postMessage({ audio, lines, model } satisfies SyncRequest, [audio.buffer]);
    });
  } finally {
    worker.terminate();
  }
}

/** Lyric alignment is optional. A failed or skipped pass must not lose the import. */
export async function alignImport(file: Blob, lines: LyricLine[], signal: AbortSignal, progress: (part: number) => void) {
  if (lines.filter((l) => l.at !== null && /[a-z]/i.test(l.text)).length >= 2) {
    progress(0);
    try {
      const aligned = await matchVocals(file, lines, signal, progress);
      if (aligned && !signal.aborted) return { lyrics: aligned, originalLyrics: lines };
    } catch (error) {
      if (!signal.aborted) console.warn('Keeping the original lyric timing.', error);
    }
  }
  return { lyrics: lines };
}
