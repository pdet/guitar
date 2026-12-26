/** A link on the shelf before the player adds a recording for analysis. */
export interface VideoSong {
  id: string;
  title: string;
  added: number;
  videoId: string;
}

/** Keep only a video ID. Never embed a pasted URL or forward share tokens. */
export function youtubeId(input: string): string | null {
  const value = input.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  let id: string | null | undefined;
  if (host === 'youtu.be') id = path.slice(1);
  else if (['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
    id = path === '/watch' ? url.searchParams.get('v') : /^\/(?:shorts|embed|live)\/([^/]+)$/.exec(path)?.[1];
  } else if (host === 'youtube-nocookie.com') id = /^\/embed\/([^/]+)$/.exec(path)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export const watchUrl = (id: string) => 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);

export async function videoTitle(id: string): Promise<string> {
  const query = new URLSearchParams({ url: watchUrl(id), format: 'json' });
  try {
    const response = await fetch('https://www.youtube.com/oembed?' + query, {
      signal: AbortSignal.timeout(3500), credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    if (response.ok) {
      const { title } = await response.json();
      if (typeof title === 'string' && title.trim()) return title.trim().slice(0, 100);
    }
  } catch {
    // Metadata can be blocked even when the video plays.
  }
  return 'YouTube · ' + id;
}

/** Only called after the player confirms public-domain status and download permission. */
export async function publicAudioFile(id: string, signal: AbortSignal): Promise<File> {
  const response = await fetch('/api/public-domain-audio/' + id, {
    method: 'POST', headers: { 'X-Emberstring-Permission': 'public-domain-download-authorized' }, signal,
  });
  if (response.status === 429) throw new Error('Another import is running. Try again shortly.');
  if (response.status === 422) throw new Error('Choose a recording between 8 seconds and 12 minutes with M4A audio.');
  if (response.status === 502) throw new Error('yt-dlp could not get the audio. Check the link or attach a local file.');
  if (!response.ok || response.headers.get('content-type') !== 'audio/mp4') {
    throw new Error('Run Emberstring on localhost with yt-dlp installed to import audio.');
  }
  return new File([await response.blob()], id + '.m4a', { type: 'audio/mp4' });
}
