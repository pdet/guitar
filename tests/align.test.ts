import { describe, expect, it } from 'vitest';
import { alignLyrics, peaks } from '../src/import/align';

const words = ['Check the first marker', 'Read another sentence', 'Find the starting point', 'Finish the last example'];
const lines = words.map((text, i) => ({ text, at: 5 + i * 6 }));
const tokens = (offset: number[]) => lines.flatMap(({ text, at }, i) =>
  Array.from(text.toUpperCase().replace(/ /g, ''), (c, j) => ({
    time: at + offset[i]! + j * 0.1, token: "____|ETAONIHSRDLUMWCFGYPBVK'XJQZ".indexOf(c),
  })));

describe('vocal alignment', () => {
  it('collapses repeated predictions and trims the overlapping context', () => {
    const logits = new Float32Array(32 * 7);
    [4, 5, 5, 0, 5, 14, 17].forEach((t, i) => logits[32 * i + t] = 9);
    expect(peaks(logits, 0, 0.02, 0.12).map((e) => e.token)).toEqual([5, 5, 14]);
  });

  it('corrects an intro and gradual drift while retaining words and blank markers', () => {
    const input = [lines[0]!, { text: '', at: 8 }, ...lines.slice(1)];
    const result = alignLyrics(input, tokens([2, 2.2, 2.4, 2.6]), 35)!;
    expect(result.map((l) => l.text)).toEqual(input.map((l) => l.text));
    [7, 10.1, 13.2, 19.4, 25.6].forEach((at, i) => expect(Math.abs(result[i]!.at! - at)).toBeLessThan(0.2));
    expect(input[0]!.at).toBe(5);
  });

  it('interpolates over an obscured line and corrects early vocals', () => {
    const heard = tokens([-2, -2, -2, -2]).filter((p) => p.time < 8 || p.time >= 14);
    expect(alignLyrics(lines, heard, 30)?.map((l) => l.at)).toEqual([3, 9, 15, 21]);
  });

  it('declines weak or contradictory matches', () => {
    expect(alignLyrics(lines, [], 30)).toBeNull();
    expect(alignLyrics(lines, tokens([0, 0, 0, 0]).slice(0, 12), 30)).toBeNull();
    expect(alignLyrics(lines, tokens([-3, -1, 1, 3]), 30)).toBeNull();
  });
});
