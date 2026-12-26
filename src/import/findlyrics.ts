import { readSheet } from './lyrics';

/**
 * Looks lyrics up at lrclib.net, a free collection that needs no account and answers browsers directly
 * (https://lrclib.net/docs). It is told the title and the artist, only when the player asks for it.
 */
const SEARCH = 'https://lrclib.net/api/search';
/** The site wants to know what kind of program is asking. */
const HEADERS = { 'Lrclib-Client': 'Guitar practice page v0.1' };
const PATIENCE = 15_000;
/** Longer than any song: not lyrics. */
const LONGEST = 20_000;

export type LookupProblem = 'offline' | 'silent' | 'busy' | 'strange' | 'nothing' | 'instrumental';
export class LookupError extends Error {
  constructor(
    readonly problem: LookupProblem,
    /** Seconds the site wants to be left alone. */
    readonly wait = 0,
  ) {
    super(problem);
  }
}

export interface Found {
  title: string;
  artist: string;
  /** 0 when the site does not say. */
  seconds: number;
  timed: boolean;
  /** As they came: plain lines, or lines with times like an .lrc file. */
  words: string;
}

const NOISE =
  /\b(?:official\s+(?:(?:music|lyrics?|hd|4k)\s+)*(?:video|audio|clip|visuali[sz]er)|(?:music|lyrics?)\s+video|(?:with\s+)?lyrics\s*$|(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+\d{4})?|\d{2,3}\s?kbps|\d{3,4}p|hd|hq|4k|(?:www\.)?[\w-]+\.(?:com|net|cc))(?!\w)/gi;
/** What video sites put behind the name: eleven letters and digits in no order. */
const VIDEO_ID = /-(?=[\w-]*(?:\d|[a-z][A-Z]))[\w-]{11}$/;

/** Title and artist as far as the name of a file gives them away: "Artist - Title (Official Video) [id]". */
export function guessNames(name: string): { title: string; artist: string } {
  const parts = name
    .replace(/[([{【（][^)\]}】）]*(?:[)\]}】）]|$)/g, ' ')
    .replace(VIDEO_ID, '')
    .replace(NOISE, ' ')
    .replace(/[)\]}】）]/g, ' ')
    .split(/\s[-–—|｜]+(?=\s|$)|^\s*[-–—|｜]+\s/)
    .map((p) => p.replace(/\s+/g, ' ').trim().replace(/^0\d /, ''))
    .filter(Boolean);
  if (parts.length < 2) return { title: parts[0] ?? name.trim(), artist: '' };
  // "Artist - Album - 03 - Title"
  const track = parts.findIndex((p, i) => i > 0 && i < parts.length - 1 && /^\d{1,2}$/.test(p));
  return { title: parts[track + 1 || 1]!, artist: parts[0]! };
}

/** How far a version is from the recording in length, in steps of a few seconds. 0: as good as the same. */
export const apart = (found: Found, seconds: number) => Math.floor(Math.abs(found.seconds - seconds) / 4);

const hasTimes = (words: string) => readSheet(words).some((l) => l.at !== null && l.text);

function read(record: Record<string, unknown>): Found {
  const text = (key: string, most: number) => {
    const value = record[key];
    return typeof value === 'string' && value.length <= most ? value.trim() : '';
  };
  const synced = text('syncedLyrics', LONGEST);
  const words = hasTimes(synced) ? synced : text('plainLyrics', LONGEST);
  const { duration } = record;
  return { title: text('trackName', 300), artist: text('artistName', 300), seconds: typeof duration === 'number' && duration > 0 && duration < 36_000 ? duration : 0, timed: hasTimes(words), words };
}

/** Until when the site wants to be left alone. */
let quiet = 0;

/** Versions of a song with their words, those about as long as the recording first. */
export async function lookUp(title: string, artist: string, seconds: number, timeout = PATIENCE): Promise<Found[]> {
  const pause = () => new LookupError('busy', Math.ceil((quiet - Date.now()) / 1000));
  if (Date.now() < quiet) throw pause();
  if (navigator.onLine === false) throw new LookupError('offline');

  let records: unknown;
  try {
    const query = new URLSearchParams({ track_name: title, ...(artist ? { artist_name: artist } : {}) });
    const answer = await fetch(`${SEARCH}?${query}`, { headers: HEADERS, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeout) });
    if (answer.status === 429 || answer.status === 503) {
      quiet = Date.now() + (Number(answer.headers.get('Retry-After')) || 60) * 1000;
      throw pause();
    }
    if (!answer.ok) throw new LookupError('silent');
    records = await answer.json();
  } catch (e) {
    if (e instanceof LookupError) throw e;
    throw new LookupError(e instanceof SyntaxError ? 'strange' : 'silent');
  }

  if (!Array.isArray(records)) throw new LookupError('strange');
  const songs = records.filter((r): r is Record<string, unknown> => typeof r?.trackName === 'string');
  if (records.length && !songs.length) throw new LookupError('strange');
  const found = songs.map(read).filter((f, i, all) => f.title && f.words && all.findIndex((o) => o.words === f.words && o.seconds === f.seconds) === i);
  if (!found.length) throw new LookupError(songs.some((r) => r.instrumental === true) ? 'instrumental' : 'nothing');
  return found.sort((a, b) => apart(a, seconds) - apart(b, seconds) || Number(b.timed) - Number(a.timed));
}


/** Only auto-select timed lyrics for a close match. Leave other versions to the manual search. */
export async function syncedLyrics(name: string, seconds: number) {
  const { title, artist } = guessNames(name);
  if (!title || name.startsWith('YouTube · ')) return;
  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  try {
    const results = await lookUp(title, artist, seconds, 4500);
    const matches = results.filter((r) =>
      r.timed && r.seconds && Math.abs(r.seconds - seconds) <= 3 &&
      normalize(r.title) === normalize(title) && (!artist || normalize(r.artist) === normalize(artist)));
    if (!matches.length || new Set(matches.map((r) => normalize(r.artist))).size > 1) return;
    const best = matches.sort((a, b) => Math.abs(a.seconds - seconds) - Math.abs(b.seconds - seconds))[0]!;
    const timed = readSheet(best.words).flatMap(({ text, at }) => at === null || at >= seconds ? [] : [{ text, at }]);
    return timed.some((l) => l.text) ? timed : undefined;
  } catch (error) {
    // Network failures, instrumentals and missing lyrics should never prevent practice.
    if (!(error instanceof LookupError)) throw error;
  }
}
