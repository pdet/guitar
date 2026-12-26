import { alignImport } from './sync';
import { syncedLyrics } from './findlyrics';
import type { VideoSong } from './youtube';
import type { FromImporter, ToImporter } from './import.worker';
import { MODEL_RATE } from './rates';
import { ANALYSIS, reheard, upToDate, type Song } from './song';

/**
 * The player's own songs. Everything stays in this browser: files are read, analysed and stored
 * (IndexedDB) on this computer and never sent anywhere.
 */
const DATABASE = 'emberstring';
const LONGEST = 12 * 60;

export type ImportProblem = 'format' | 'long' | 'short' | 'storage' | 'failed';
export class ImportError extends Error {
  constructor(readonly problem: ImportProblem) {
    super(problem);
  }
}

let opened: Promise<IDBDatabase> | null = null;
function database() {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    let ask: IDBOpenDBRequest;
    try {
      ask = indexedDB.open(DATABASE, 1);
    } catch {
      return reject(new ImportError('storage')); // Some browsers throw at once when they may not keep anything.
    }
    ask.onupgradeneeded = () => {
      ask.result.createObjectStore('songs', { keyPath: 'id' });
      ask.result.createObjectStore('files');
    };
    ask.onsuccess = () => {
      // The browser may close it, for example when the site data is cleared.
      ask.result.onclose = () => (opened = null);
      resolve(ask.result);
    };
    ask.onerror = () => reject(new ImportError('storage'));
  });
  opened.catch(() => (opened = null));
  return opened;
}

async function inStores<T>(mode: IDBTransactionMode, work: (songs: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const t = db.transaction(['songs', 'files'], mode);
    const ask = work(t.objectStore('songs'), t.objectStore('files'));
    t.oncomplete = () => resolve(ask.result);
    t.onerror = t.onabort = () => reject(new ImportError('storage'));
  });
}

/** A stored song as far as it can be brought up to date. A link without a recording stays as it is. */
const current = <T extends Song | VideoSong>(entry: T) => ('beats' in entry ? upToDate(entry) : entry) as T;

export async function listSongs() {
  const entries = await inStores('readonly', (songs) => songs.getAll()) as (Song | VideoSong)[];
  return entries.map(current).sort((a, b) => b.added - a.added);
}

/** Changes a song as it is stored now, and resolves with the result. One that was deleted in the meantime stays deleted. */
async function change<T extends Song | VideoSong>(id: string, edit: (now: T) => T): Promise<T | undefined> {
  let next: T | undefined;
  await inStores('readwrite', (songs) => {
    const there = songs.get(id);
    there.onsuccess = () => there.result && songs.put((next = edit(current(there.result))));
    return there;
  });
  return next;
}

/** Saves the player's changes. If the song was listened to again in the meantime, the newer analysis stays and comes back. */
export const saveSong = <T extends Song | VideoSong>(song: T) =>
  change<T>(song.id, (now) => ('beats' in song && 'beats' in now && now.heardAt !== song.heardAt ? (reheard(song, now) as Song & T) : song));
// Re-adding a link must never overwrite an attached recording or its corrections.
export const addVideo = (video: VideoSong) => inStores('readwrite', (songs) => songs.add(video));

/** Files are kept as plain bytes, because private windows of Safari cannot store a file. Older songs still have a file. */
export async function loadFile(id: string): Promise<Blob> {
  const kept = (await inStores('readonly', (_, files) => files.get(id))) as ArrayBuffer | Blob | undefined;
  if (!kept) throw new ImportError('storage');
  return new Blob([kept]);
}
export const deleteSong = (id: string) =>
  inStores('readwrite', (songs, files) => {
    songs.delete(id);
    return files.delete(id);
  });

// --- worker -----------------------------------------------------------------

let worker: Worker | null = null;
let lastId = 0;
const waiting = new Map<number, { done(m: FromImporter): void; fail(e: Error): void; progress?(part: number): void }>();

type Request = ToImporter extends infer M ? (M extends { id: number } ? Omit<M, 'id'> : never) : never;

function ask(message: Request, transfer: Transferable[], progress?: (part: number) => void): Promise<FromImporter> {
  if (!worker) {
    worker = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<FromImporter>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      if (e.data.type === 'progress') return w.progress?.(e.data.part);
      waiting.delete(e.data.id);
      if (e.data.type !== 'failed') return w.done(e.data);
      if (e.data.reason !== 'short') console.error('Song import:', e.data.reason);
      w.fail(new ImportError(e.data.reason === 'short' ? 'short' : 'failed'));
    };
    worker.onerror = (e) => {
      console.error('Song import:', e.message);
      for (const w of waiting.values()) w.fail(new ImportError('failed'));
      waiting.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++lastId;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail, ...(progress ? { progress } : {}) });
    worker!.postMessage({ ...message, id }, transfer);
  });
}

// --- adding and playing -----------------------------------------------------

const titleOf = (name: string) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/_/g, ' ')
    .replace(/^\d+\s*[-.]\s*/, '')
    .trim() || 'Untitled song';

/** The sound of a file as the analysis wants it. */
async function read(ctx: BaseAudioContext, file: Blob) {
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new ImportError('format');
  }
  if (audio.duration > LONGEST) throw new ImportError('long');
  if (audio.duration < 8) throw new ImportError('short');
  const offline = new OfflineAudioContext(1, Math.ceil(audio.duration * MODEL_RATE), MODEL_RATE);
  const src = offline.createBufferSource();
  src.buffer = audio;
  src.connect(offline.destination);
  src.start();
  return { seconds: audio.duration, mono: (await offline.startRendering()).getChannelData(0) };
}

async function analyse(ctx: BaseAudioContext, file: Blob, title: string, progress: (part: number) => void): Promise<Song> {
  const { seconds, mono } = await read(ctx, file);
  const modelUrl = new URL(`${import.meta.env.BASE_URL}basic-pitch/model.json`, location.href).href;
  const answer = await ask({ type: 'analyse', title, seconds, mono, modelUrl }, [mono.buffer], progress);
  if (answer.type !== 'song') throw new ImportError('failed');
  return answer.song;
}

/** Reads a sound file, works out its beats, chords, strumming and tune, and keeps both. */
export async function addSong(ctx: BaseAudioContext, file: File, progress: (part: number) => void, video?: VideoSong,
  sync?: { signal: AbortSignal; progress(part: number): void }): Promise<Song> {
  const analysed = await analyse(ctx, file, titleOf(file.name), progress);
  // Keep the new recording's UUID so cached audio and practice settings cannot
  // carry over when a player deletes and later adds the same video again.
  const song = video ? { ...analysed, title: video.title, videoId: video.videoId } : analysed;
  if (sync) {
    const lines = await syncedLyrics(song.title, song.seconds);
    if (lines) Object.assign(song, await alignImport(file, lines, sync.signal, sync.progress));
  }
  const bytes = await file.arrayBuffer();
  await inStores('readwrite', (songs, files) => {
    if (video) songs.delete(video.id);
    files.put(bytes, song.id);
    return songs.put(song);
  });
  return song;
}

/** Works everything out afresh. Title, capo, chosen strumming and words stay, also those changed meanwhile; corrected chords and beats do not. */
export async function hearAgain(ctx: BaseAudioContext, song: Song, progress: (part: number) => void) {
  const heard = await analyse(ctx, await loadFile(song.id), song.title, progress);
  return change<Song>(song.id, (now) => reheard(now, heard));
}

/** Works out only the strumming afresh, on the beats and bars as the player left them. */
export async function hearStrumming(ctx: BaseAudioContext, song: Song) {
  const { mono } = await read(ctx, await loadFile(song.id));
  const { bpm, beats, meter, downbeat } = song;
  const answer = await ask({ type: 'strumming', mono, rhythm: { bpm, beats, meter, downbeat } }, [mono.buffer]);
  if (answer.type !== 'strummed') throw new ImportError('failed');
  return change<Song>(song.id, (now) => ({ ...now, heardStrum: answer.bar, version: ANALYSIS, heardAt: Date.now() }));
}

let decoded: { id: string; audio: AudioBuffer } | null = null;
let slice: { key: string; buffer: AudioBuffer } | null = null;

/** A stretch of the song at the chosen speed. Times before 0 are silence. */
export async function recordingOf(ctx: BaseAudioContext, song: Song, start: number, end: number, speed: number): Promise<AudioBuffer> {
  const key = [song.id, start.toFixed(3), end.toFixed(3), speed].join();
  if (slice?.key === key) return slice.buffer;
  if (decoded?.id !== song.id) {
    decoded = { id: song.id, audio: await ctx.decodeAudioData(await (await loadFile(song.id)).arrayBuffer()) };
  }
  const { audio } = decoded;
  const rate = audio.sampleRate;
  const first = Math.round(start * rate);
  // A little more than asked for, so the last note can ring out.
  const length = Math.round((end - start + 1.2) * rate);
  const part = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, c) => {
    const out = new Float32Array(length);
    const from = Math.max(0, first);
    out.set(audio.getChannelData(c).subarray(from, Math.max(from, first + length)), from - first);
    return out;
  });
  let channels = part;
  if (speed !== 1) {
    const answer = await ask({ type: 'stretch', channels: part, rate, speed }, part.map((p) => p.buffer));
    if (answer.type !== 'stretched') throw new ImportError('failed');
    channels = answer.channels as Float32Array<ArrayBuffer>[];
  }
  const buffer = ctx.createBuffer(channels.length, channels[0]!.length, rate);
  channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  slice = { key, buffer };
  return buffer;
}
