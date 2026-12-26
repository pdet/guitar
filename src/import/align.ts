import type { LyricLine } from './lyrics';

// CTC token indices in the English wav2vec2-base-960h vocabulary.
const vocabulary = "____|ETAONIHSRDLUMWCFGYPBVK'XJQZ";
export interface Peak { token: number; time: number }

/** Collapse adjacent predictions, retaining just the time of each letter's onset. */
export function peaks(logits: Float32Array, start: number, from: number, to: number) {
  const events: Peak[] = [];
  let previous = 0;
  for (let i = 0; i < logits.length; i += 32) {
    let best = 0;
    for (let j = 1; j < 32; j++) if (logits[i + j]! > logits[i + best]!) best = j;
    const time = start + (i / 32) * 0.02 + 0.0125;
    if (time >= from && time < to && best > 4 && best !== 27 && best !== previous) events.push({ token: best, time });
    previous = best;
  }
  return events;
}

const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]!;

/** Match only the supplied lines. Instrumentals, extra words and missing letters can be skipped. */
export function alignLyrics(lines: LyricLine[], heard: Peak[], seconds: number): LyricLine[] | null {
  const targets = lines.flatMap(({ text, at }, line) => {
    if (at === null || !text || /^\[.*\]$/.test(text)) return [];
    const letters = text.toUpperCase().replace(/[^A-Z]/g, '');
    const span = Math.min(letters.length * 0.105, (lines[line + 1]?.at ?? seconds) - at);
    return Array.from(letters, (c, pos) => ({
      token: vocabulary.indexOf(c), line, pos, size: letters.length, expected: at + span * pos / letters.length,
    }));
  });
  const n = targets.length;
  const m = heard.length;
  if (!m || !n || n * m > 60_000_000) return null;
  // Global sequence alignment keeps repeated choruses in order. Prefer the original
  // timestamps when the same letters are heard twice, without fixing the intro length.
  const path = new Uint8Array(n * m);
  let prev = new Float32Array(m + 1);
  let row = prev.slice();
  for (let i = 0; i < n; i++) {
    const target = targets[i]!;
    row[0] = prev[0]! - 0.55;
    for (let j = 0; j < m; j++) {
      const event = heard[j]!;
      const delta = Math.abs(event.time - target.expected);
      const pair = prev[j]! + (target.token === event.token ? 2 : -0.65) - Math.min(4, delta * 0.065);
      const skip = prev[j + 1]! - 0.55;
      const extra = row[j]! - (i === n - 1 ? 0 : 0.55);
      const best = Math.max(pair, skip, extra);
      row[j + 1] = best;
      path[i * m + j] = best === pair ? 1 : best === skip ? 2 : 3;
    }
    [row, prev] = [prev, row];
  }
  const matches = lines.map(() => [] as { pos: number; time: number; size: number }[]);
  for (let i = n, j = m; i && j;) {
    const step = path[(i - 1) * m + j - 1];
    if (step === 2) i--;
    else if (step === 3) j--;
    else {
      const target = targets[--i]!;
      const event = heard[--j]!;
      if (target.token === event.token) matches[target.line]!.push({ ...target, time: event.time });
    }
  }

  // Trust an onset only with evidence from the beginning AND the rest of the line.
  const anchors = matches.flatMap((hits, i) => {
    const first = hits.at(-1);
    if (!first || first.pos > 2 || hits.length < Math.max(4, first.size * 0.46)) return [];
    if (hits.at(-3)!.time - first.time > 1.8 || hits[0]!.time - first.time > first.size * 0.35 + 2) return [];
    const at = lines[i]!.at!;
    return [{ at, delta: first.time - first.pos * 0.085 - at }];
  });
  const count = lines.filter((l) => l.text).length;
  if (anchors.length < Math.max(2, count * 0.12)) return null;
  // Reject isolated matches. Nearby lines usually need a similar correction, even
  // when a live performance gets faster or has a longer instrumental break.
  const good = anchors.filter((a, i) => anchors.some((b, j) =>
    i !== j && Math.abs(i - j) <= 2 && Math.abs(a.delta - b.delta) <= 0.85 + Math.abs(a.at - b.at) * 0.025));
  if (good.length < Math.max(2, count * 0.1)) return null;
  const knots = good.map(({ at, delta }, i) => {
    const around = good.slice(Math.max(0, i - 2), i + 3).filter((a) => Math.abs(a.delta - delta) <= 1.2);
    return { at, delta: 0.6 * delta + 0.4 * median(around.map((a) => a.delta)) };
  });
  let last = 0;
  return lines.map(({ at, text }) => {
    if (at === null) return { text, at };
    const left = knots.findLast((k) => k.at <= at) ?? knots[0]!;
    const right = knots.find((k) => k.at > at) ?? left;
    const mix = right.at > left.at ? (at - left.at) / (right.at - left.at) : 0;
    last = Math.min(seconds, Math.max(last, at + left.delta + mix * (right.delta - left.delta)));
    return { text, at: last };
  });
}
