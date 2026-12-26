import { chordChanges, findChords } from './chords';
import { findMelody } from './melody';
import { FPS, KEYS, LOWEST_KEY, transcribe } from './model';
import { attackCurve, findRhythm, type Rhythm } from './rhythm';
import { makeSong, type Song } from './song';
import { stretch } from './stretch';
import { findStrumming, type Strumming } from './strumming';

export type ToImporter =
  | { type: 'analyse'; id: number; title: string; seconds: number; mono: Float32Array; modelUrl: string }
  | { type: 'strumming'; id: number; mono: Float32Array; rhythm: Rhythm }
  | { type: 'stretch'; id: number; channels: Float32Array[]; rate: number; speed: number };

export type FromImporter =
  | { type: 'progress'; id: number; part: number }
  | { type: 'song'; id: number; song: Song }
  | { type: 'strummed'; id: number; bar: Strumming }
  | { type: 'stretched'; id: number; channels: Float32Array[] }
  | { type: 'failed'; id: number; reason: string };

const post = self as unknown as { postMessage(message: FromImporter, transfer?: Transferable[]): void };

self.onmessage = async (e: MessageEvent<ToImporter>) => {
  const m = e.data;
  try {
    if (m.type === 'stretch') {
      const channels = stretch(m.channels, m.rate, m.speed);
      post.postMessage({ type: 'stretched', id: m.id, channels }, channels.map((c) => c.buffer as ArrayBuffer));
      return;
    }
    if (m.type === 'strumming') return post.postMessage({ type: 'strummed', id: m.id, bar: findStrumming(attackCurve(m.mono), m.rhythm) });
    const roll = await transcribe(m.mono, m.modelUrl, (part) => post.postMessage({ type: 'progress', id: m.id, part }));
    const attacks = attackCurve(m.mono);
    const rhythm = findRhythm(attacks, chordChanges(roll));
    if (rhythm.beats.length < 8) throw new Error('short');
    const harmony = findChords(roll, rhythm);
    const tune = findMelody(roll, rhythm.beats, harmony);

    // How much of the sound is the tune itself tells a solo guitar from a band.
    let all = 1e-9;
    let own = 0;
    for (const v of roll.sounding) if (v > 0.15) all += v;
    for (const n of tune) {
      const end = Math.min(roll.frames, Math.round((n.at + n.length) * FPS));
      for (let f = Math.max(0, Math.round(n.at * FPS)); f < end; f++) {
        const v = roll.sounding[f * KEYS + n.midi - LOWEST_KEY]!;
        if (v > 0.15) own += v;
      }
    }
    post.postMessage({ type: 'song', id: m.id, song: makeSong(m.title, m.seconds, rhythm, harmony, tune, own / all, findStrumming(attacks, rhythm)) });
  } catch (error) {
    post.postMessage({ type: 'failed', id: m.id, reason: error instanceof Error ? error.message : String(error) });
  }
};
