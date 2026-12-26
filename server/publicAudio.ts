import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Connect, Plugin } from 'vite';

const run = promisify(execFile);
const limit = 24 * 1024 * 1024;

async function extract(id: string, signal: AbortSignal) {
  const local = resolve('.venv-ytdlp/bin/yt-dlp');
  const { stdout } = await run(existsSync(local) ? local : 'yt-dlp', [
    '--ignore-config', '--no-plugin-dirs', '--no-playlist', '--no-cache-dir',
    '--js-runtimes', 'node:' + process.execPath, '--quiet', '--no-progress',
    '--match-filter', 'duration >= 8 & duration <= 720 & !is_live',
    '--max-filesize', String(limit), '--socket-timeout', '15', '--retries', '1',
    '-f', 'bestaudio[ext=m4a][protocol=https]', '-o', '-',
    '--', 'https://www.youtube.com/watch?v=' + id,
  ], { encoding: 'buffer', timeout: 90000, maxBuffer: limit, signal });
  return stdout;
}

// The browser and the server must both be local. No user-supplied URLs or shell commands.
export function audioHandler(download = extract): Connect.NextHandleFunction {
  let busy = false;
  return async (req, res, next) => {
    if (!req.url?.startsWith('/api/public-domain-audio/')) return next();
    res.setHeader('Cache-Control', 'no-store');
    const host = req.headers.host ?? '';
    if (!['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
        !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
        req.headers.origin !== 'http://' + host || req.method !== 'POST' ||
        req.headers['x-emberstring-permission'] !== 'public-domain-download-authorized') {
      res.writeHead(403).end();
      return;
    }
    const id = /^\/api\/public-domain-audio\/([\w-]{11})$/.exec(req.url)?.[1];
    if (!id || busy) {
      res.writeHead(busy ? 429 : 400).end();
      return;
    }
    busy = true;
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const audio = await download(id, controller.signal);
      if (audio.toString('ascii', 4, 8) !== 'ftyp') res.writeHead(422).end();
      else res.writeHead(200, { 'Content-Type': 'audio/mp4' }).end(audio);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!res.destroyed) res.writeHead(code === 'ENOENT' ? 503 : 502).end();
    } finally {
      busy = false;
    }
  };
}

export const publicAudio: Plugin = {
  name: 'emberstring-public-audio',
  configureServer(server) { server.middlewares.use(audioHandler()); },
  configurePreviewServer(server) { server.middlewares.use(audioHandler()); },
};
