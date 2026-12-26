import { describe, expect, it, vi } from 'vitest';
import { videoTitle, youtubeId } from '../src/import/youtube';

const id = 'aB2_4-67890';

describe('YouTube links', () => {
  it.each([
    ` https://www.youtube.com/watch?list=abc&v=${id}&t=20 `,
    `https://youtu.be/${id}?si=xyz`,
    `music.youtube.com/watch?v=${id}`,
    `http://m.youtube.com/shorts/${id}/`,
    `youtube.com/live/${id}`,
    `www.youtube-nocookie.com/embed/${id}`,
  ])('keeps only the video ID from %s', (url) => expect(youtubeId(url)).toBe(id));

  it.each([
    '', 'youtube.com/playlist?list=abc', 'https://youtu.be/short',
    `https://youtube.com.example.org/watch?v=${id}`, `https://youtube.com@evil.org/watch?v=${id}`,
    `https://youtu.be/${id}/more`, `javascript:alert(1)`, `https://youtube.com/watch?v=${id}%22`,
  ])('rejects %s', (url) => expect(youtubeId(url)).toBeNull());

  it('still gives a link a name when YouTube is unavailable', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    try {
      expect(await videoTitle(id)).toContain(id);
    } finally {
      fetch.mockRestore();
    }
  });
});
