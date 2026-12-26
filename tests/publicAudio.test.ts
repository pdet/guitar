import { Buffer } from 'node:buffer';
import { describe, expect, it, vi } from 'vitest';
import type { Connect } from 'vite';
import { audioHandler } from '../server/publicAudio';

const url = '/api/public-domain-audio/aB2_4-67890';
const headers = {
  host: 'localhost:4173', origin: 'http://localhost:4173',
  'x-emberstring-permission': 'public-domain-download-authorized',
};

function setup() {
  const audio = Buffer.from('0000ftypM4A ');
  const download = vi.fn(async (_id: string, _signal: AbortSignal) => audio);
  const handle = audioHandler(download);
  const request = async (changes = {}) => {
    const req = { socket: { remoteAddress: '::1' }, method: 'POST', headers, url, ...changes };
    const res = { once: vi.fn(), setHeader: vi.fn(), writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
    await handle(req as unknown as Connect.IncomingMessage, res as unknown as Parameters<typeof handle>[1], vi.fn());
    return res;
  };
  return { audio, download, request };
}

describe('local audio import', () => {
  it.each([
    { method: 'GET' },
    { headers: { ...headers, origin: 'https://other.example' } },
    { headers: { ...headers, host: 'other.example', origin: 'http://other.example' } },
    { headers: { host: headers.host, origin: headers.origin } },
    { socket: { remoteAddress: '192.168.1.1' } },
    { url: url + '?list=xyz' },
    { url: '/api/public-domain-audio/https://example.com' },
  ])('refuses unsafe requests %o', async (changes) => {
    const { request, download } = setup();
    const res = await request(changes);
    expect([400, 403]).toContain(res.writeHead.mock.calls[0]![0]);
    expect(download).not.toHaveBeenCalled();
  });

  it('passes a single video ID and returns M4A', async () => {
    const { request, download, audio } = setup();
    const res = await request();
    expect(download).toHaveBeenCalledWith('aB2_4-67890', expect.any(AbortSignal));
    expect(res.writeHead).toHaveBeenCalledWith(200, { 'Content-Type': 'audio/mp4' });
    expect(res.end).toHaveBeenCalledWith(audio);
  });

  it('rejects empty results and allows retry after failure', async () => {
    const { request, download } = setup();
    download.mockResolvedValueOnce(Buffer.alloc(0)).mockRejectedValueOnce(new Error('offline'));
    expect((await request()).writeHead).toHaveBeenCalledWith(422);
    expect((await request()).writeHead).toHaveBeenCalledWith(502);
    expect((await request()).writeHead).toHaveBeenCalledWith(200, expect.anything());
  });
});
