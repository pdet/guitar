import { timeAt, type Song } from './song';

/** One line of words. `at` is where it starts in the recording, in seconds, once that is known. */
export interface LyricLine {
  text: string;
  at: number | null;
}

interface SheetLine {
  text: string;
  at: number | null;
  chords: { name: string; column: number }[];
}

const CHORD = /^[A-G][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M|º|°|ø|\+|-|\d|[#b]\d|\([^)]*\))*(?:\/[A-G][#b♯♭]?)?$/;
/** Things that stand between chords without being one. */
const FILLER = /^(?:\||\|\||:|-|–|%|\*|\(?[xX]?\d+[xX]?\)?|N\.?C\.?)$/;
const STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Root (0 is C) and whether it is minor: all that matters when comparing with what was heard. */
function core(name: string): { root: number; minor: boolean } | null {
  const m = /^([A-G])([#b♯♭]?)(.*)$/.exec(name);
  if (!m) return null;
  const shift = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
  return { root: (STEPS[m[1]!]! + shift + 12) % 12, minor: /^(?:m(?!aj)|min|-|dim|º|°|ø)/.test(m[3]!) };
}

const tokens = (line: string) => [...line.matchAll(/\S+/g)].map((m) => ({ text: m[0].replace(/^\((?=[A-G])(.*)\)$/, '$1'), column: m.index }));

function chordLine(line: string): SheetLine['chords'] | null {
  const all = tokens(line);
  if (!all.length || !all.every((t) => CHORD.test(t.text) || FILLER.test(t.text))) return null;
  const chords = all.filter((t) => CHORD.test(t.text)).map((t) => ({ name: t.text, column: t.column }));
  return chords.length ? chords : null;
}

/** Reads plain words, a chord sheet (chords above the words, or [in] brackets between them) or an .lrc file with times. */
export function readSheet(source: string): SheetLine[] {
  const rows = source
    .replace(/^\uFEFF/, '')
    .replace(/\[\/?(?:ch|tab)\]/g, '')
    .replace(/\t/g, '    ')
    .split(/\r\n|\r|\n/);
  const lines: SheetLine[] = [];
  let above: SheetLine['chords'] | null = null;
  const flush = () => {
    // Chords without words under them: an interlude.
    if (above) lines.push({ text: '', at: null, chords: above });
    above = null;
  };
  for (const row of rows) {
    const stamps = [...row.matchAll(STAMP)];
    if (stamps.length) {
      const text = row.replace(STAMP, '').replace(/<\d+:\d+(?:[.:]\d+)?>/g, '').trim();
      for (const [, m, s, f = '0'] of stamps) lines.push({ text, at: Number(m) * 60 + Number(s) + Number(f) / 10 ** f.length, chords: [] });
      continue;
    }
    if (!row.trim()) {
      flush();
      continue;
    }
    const chords = chordLine(row);
    if (chords) {
      flush();
      above = chords;
      continue;
    }
    // "[Chorus]", "[ar:Somebody]"
    if (/^\s*\[[^\]]*\]\s*$/.test(row) && !CHORD.test(row.trim().slice(1, -1))) {
      flush();
      continue;
    }
    const inline: SheetLine['chords'] = [];
    let text = '';
    let last = 0;
    for (const m of row.matchAll(/\[([^[\]]+)\]/g)) {
      if (!CHORD.test(m[1]!)) continue;
      text += row.slice(last, m.index);
      inline.push({ name: m[1]!, column: text.length });
      last = m.index + m[0].length;
    }
    text += row.slice(last);
    const indent = text.length - text.trimStart().length;
    const own = (inline.length ? inline : (above ?? [])).map((c) => ({ ...c, column: Math.max(0, c.column - indent) }));
    lines.push({ text: text.trim(), at: null, chords: own });
    above = null;
  }
  flush();
  return lines.some((l) => l.at !== null) ? lines.filter((l) => l.at !== null).sort((a, b) => a.at! - b.at!) : lines;
}

interface Stretch {
  root: number;
  minor: boolean;
  /** Beat where the chord starts in the recording. */
  beat: number;
}

/** Costs of the ways a sheet and a recording can differ. */
const OTHER_KIND = 0.4;
const OTHER_CHORD = 1.3;
const NOT_PLAYED = 0.8;
/** Recordings often repeat more than the sheet says. */
const NOT_WRITTEN = 0.3;

/** For every chord of the sheet the stretch of the recording it belongs to, or -1 (after Needleman and Wunsch 1970). */
function matchChords(sheet: { root: number; minor: boolean }[], heard: Stretch[], shift: number): { cost: number; at: number[] } {
  const n = sheet.length;
  const m = heard.length;
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const step = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) {
    cost[i]![0] = i * NOT_PLAYED;
    step[i]![0] = 1;
  }
  for (let j = 1; j <= m; j++) step[0]![j] = 2; // An intro costs nothing.
  for (let i = 1; i <= n; i++) {
    const s = sheet[i - 1]!;
    for (let j = 1; j <= m; j++) {
      const h = heard[j - 1]!;
      const same = (s.root + shift) % 12 === h.root;
      const pair = cost[i - 1]![j - 1]! + (same ? (s.minor === h.minor ? 0 : OTHER_KIND) : OTHER_CHORD);
      const skipSheet = cost[i - 1]![j]! + NOT_PLAYED;
      const skipHeard = cost[i]![j - 1]! + (i === n ? 0 : NOT_WRITTEN);
      const least = Math.min(pair, skipSheet, skipHeard);
      cost[i]![j] = least;
      step[i]![j] = least === pair ? 0 : least === skipSheet ? 1 : 2;
    }
  }
  const at = new Array<number>(n).fill(-1);
  for (let i = n, j = m; i > 0; ) {
    const s = step[i]![j]!;
    if (s === 0) at[--i] = --j;
    else if (s === 1) i--;
    else j--;
  }
  return { cost: cost[n]![m]!, at };
}

/**
 * Words with their times. An .lrc file brings its own; a chord sheet is laid along the chords heard in
 * the recording; plain words have none, and the player taps along instead.
 */
export function timeLyrics(source: string, song: Song): LyricLine[] {
  const lines = readSheet(source);
  if (lines.some((l) => l.at !== null)) return lines.map(({ text, at }) => ({ text, at }));

  const heard: Stretch[] = [];
  song.chords.forEach((name, beat) => {
    const c = core(name);
    if (c && (beat === 0 || name !== song.chords[beat - 1])) heard.push({ ...c, beat });
  });
  // The same chord twice in a row sounds like one.
  const written: { root: number; minor: boolean; line: number; column: number }[] = [];
  lines.forEach((l, line) => {
    for (const { name, column } of l.chords) {
      const c = core(name)!;
      const last = written.at(-1);
      if (last && last.root === c.root && last.minor === c.minor && last.line === line) continue;
      written.push({ ...c, line, column });
    }
  });
  const words = lines.map((l) => l.text);
  if (written.length < 4 || heard.length < 4) return words.filter(Boolean).map((text) => ({ text, at: null }));

  // A sheet can be written for a capo, so every key is tried. Its own key wins a draw.
  let best = matchChords(written, heard, 0);
  for (let shift = 1; shift < 12; shift++) {
    const other = matchChords(written, heard, shift);
    if (other.cost < best.cost - 1) best = other;
  }

  const starts = lines.map((_, line): number | null => {
    const own = written.map((w, i) => ({ column: w.column, at: best.at[i]!, line: w.line })).filter((w) => w.line === line && w.at >= 0);
    const first = own[0];
    if (!first) return null;
    const time = timeAt(song, heard[first.at]!.beat);
    if (!first.column) return time;
    // Words before the first chord are sung before it.
    const next = own.find((w) => w.column > first.column);
    const pace = next ? (timeAt(song, heard[next.at]!.beat) - time) / (next.column - first.column) : 0.07;
    return Math.max(0, time - Math.min((2 * 60) / song.bpm, first.column * Math.min(0.15, pace)));
  });
  return settle(starts, song.seconds).flatMap((at, i) => (words[i] ? [{ text: words[i]!, at }] : []));
}

/** Fills gaps evenly and keeps the lines in order. */
function settle(starts: (number | null)[], end: number): number[] {
  const known = starts.flatMap((at, i) => (at === null ? [] : [i]));
  const out = starts.map((at, i) => {
    if (at !== null) return at;
    const before = known.findLast((k) => k < i);
    const after = known.find((k) => k > i);
    if (before === undefined) return Math.max(0, starts[after!]! - (after! - i) * 3);
    if (after === undefined) return Math.min(end, starts[before]! + (i - before) * 3);
    return starts[before]! + ((starts[after]! - starts[before]!) * (i - before)) / (after - before);
  });
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i]!, out[i - 1]!);
  return out;
}

/**
 * Lines with the times the player tapped, one for each line that has words. The lines after the last tap keep
 * their distance to it if they had times, and follow at the usual pace if not.
 */
export function applyTaps(lines: LyricLine[], taps: number[], end: number): LyricLine[] {
  const last = taps.at(-1)!;
  const usual = taps.length > 1 ? (last - taps[0]!) / (taps.length - 1) : 4;
  let tapped = 0;
  let shift = 0;
  let after = 0;
  return lines.flatMap(({ text, at }) => {
    if (tapped < taps.length) {
      // The end of a line, where the next one was tapped anyway.
      if (!text) return [];
      const tap = taps[tapped++]!;
      shift = tap - (at ?? 0);
      return [{ text, at: tap }];
    }
    return [{ text, at: Math.min(end, at === null ? last + usual * ++after : at + shift) }];
  });
}
