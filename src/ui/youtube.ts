import { addVideo, deleteSong, listSongs, saveSong } from '../import/library';
import { publicAudioFile, videoTitle, watchUrl, youtubeId, type VideoSong } from '../import/youtube';
import { button, h } from './dom';

function show(dialog: HTMLDialogElement) {
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function permission(box: HTMLInputElement) {
  return h('label', { class: 'permission' }, box,
    'Import audio with yt-dlp. I confirm the music and recording are public domain and I have permission to download them.');
}

function lyricsOption(box: HTMLInputElement) {
  return h('label', { class: 'permission' }, box, 'Find synced lyrics for imported audio. Sends title and artist to LRCLIB.');
}

function downloader(dialog: HTMLDialogElement, note: HTMLElement) {
  const controller = new AbortController();
  dialog.addEventListener('close', () => controller.abort(), { once: true });
  return async (id: string) => {
    note.textContent = 'Getting audio with yt-dlp…';
    try {
      return await publicAudioFile(id, controller.signal);
    } catch (error) {
      note.textContent = error instanceof Error && !(error instanceof TypeError) ? error.message : 'Could not reach the local server.';
      return null;
    }
  };
}

export function linkDialog(refresh: () => void, attach: (file: File, video: VideoSong, lyrics: boolean) => void) {
  const link = h('input', { placeholder: 'https://youtu.be/…', inputmode: 'url', autocomplete: 'off', required: true });
  const title = h('input', { placeholder: 'Use the video title', maxlength: 100 });
  const note = h('p', { role: 'status' });
  const submit = h('button', { type: 'submit', class: 'btn primary' }, 'Add song');
  const dialog = h('dialog', { class: 'sign settings video', 'aria-label': 'Add from YouTube' });
  const download = downloader(dialog, note);
  const lyrics = h('input', { type: 'checkbox', checked: true });
  const audio = h('input', { type: 'checkbox', on: { change: () => {
    submit.textContent = audio.checked ? 'Import and analyze' : 'Add song';
  } } });
  const form = h('form', {},
    h('h2', {}, 'Add from YouTube'),
    h('label', {}, 'YouTube link', link),
    h('label', {}, 'Song title (optional)', title),
    permission(audio),
    lyricsOption(lyrics),
    h('p', {}, 'Leave audio unchecked to save just the video.'),
    h('p', {}, 'YouTube receives the video ID when you look up a title or open the player.'),
    note,
    h('div', { class: 'actions' }, button('Cancel', () => dialog.close()), submit),
  );
  form.onsubmit = async (event) => {
    event.preventDefault();
    const videoId = youtubeId(link.value);
    if (!videoId) {
      note.textContent = 'Paste a link to one YouTube video.';
      link.focus();
      return;
    }
    const id = 'youtube:' + videoId;
    lyrics.disabled = audio.disabled = submit.disabled = link.disabled = title.disabled = true;
    note.textContent = 'Adding song…';
    try {
      if ((await listSongs()).some((song) => song.videoId === videoId)) {
        note.textContent = 'This video is already in Your songs.';
        return;
      }
      const name = title.value.trim() || await videoTitle(videoId);
      if (!dialog.open) return;
      const file = audio.checked ? await download(videoId) : null;
      if (!dialog.open || (audio.checked && !file)) return;
      const video = { id, videoId, title: name, added: Date.now() };
      await addVideo(video);
      dialog.close();
      if (file) attach(file, video, lyrics.checked);
      else refresh();
    } catch {
      note.textContent = 'Could not save this link. Check your browser storage and try again.';
    } finally {
      lyrics.disabled = audio.disabled = submit.disabled = link.disabled = title.disabled = false;
    }
  };
  dialog.append(form);
  show(dialog);
}

function player(videoId: string, title: string) {
  return [
    h('iframe', {
      title, src: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoId),
      allow: 'encrypted-media; picture-in-picture; fullscreen', referrerpolicy: 'strict-origin-when-cross-origin',
    }),
    h('a', { class: 'link', href: watchUrl(videoId), target: '_blank', rel: 'noopener noreferrer' }, 'Open on YouTube'),
  ];
}

export function watchVideo(videoId: string, title: string) {
  const dialog = h('dialog', { class: 'sign settings video', 'aria-label': title },
    ...player(videoId, title), h('div', { class: 'actions' }, button('Close', () => dialog.close())));
  show(dialog);
}

export function videoDialog(video: VideoSong, refresh: () => void, attach: (file: File, lyrics: boolean) => void) {
  const note = h('p', { role: 'status' });
  const title = h('input', { value: video.title, 'aria-label': 'Song title', maxlength: 100, on: { change: async () => {
    title.value = title.value.trim() || video.title;
    video.title = title.value;
    try {
      await saveSong(video);
      refresh();
    } catch {
      note.textContent = 'Could not save this title.';
    }
  } } });
  const picker = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.wav,.ogg,.flac', hidden: true, on: { change: () => {
    const file = picker.files?.[0];
    if (!file) return;
    dialog.close();
    attach(file, lyrics.checked);
  } } });
  const lyrics = h('input', { type: 'checkbox', checked: true });
  const audio = h('input', { type: 'checkbox', on: { change: () => {
    add.textContent = audio.checked ? 'Import and analyze' : 'Attach audio';
  } } });
  const add = button('Attach audio', async () => {
    if (!audio.checked) return picker.click();
    add.disabled = lyrics.disabled = audio.disabled = remove.disabled = title.disabled = true;
    const file = await download(video.videoId);
    add.disabled = lyrics.disabled = audio.disabled = remove.disabled = title.disabled = false;
    if (file && dialog.open) {
      dialog.close();
      attach(file, lyrics.checked);
    }
  }, 'primary');
  let sure = false;
  const remove = button('Delete song', async () => {
    if (!sure) {
      sure = true;
      remove.textContent = 'Really delete this song?';
      return;
    }
    try {
      await deleteSong(video.id);
      dialog.close();
      refresh();
    } catch {
      note.textContent = 'Could not delete this song.';
    }
  });
  remove.className = 'link';
  const dialog = h('dialog', { class: 'sign settings video', 'aria-label': 'YouTube song' },
    h('header', {}, h('h2', {}, 'YouTube'), h('button', { type: 'button', class: 'link', autofocus: true, on: { click: () => dialog.close() } }, 'All songs')),
    title, ...player(video.videoId, video.title),
    permission(audio), lyricsOption(lyrics),
    note, picker, h('div', { class: 'actions' }, remove, add),
  );
  const download = downloader(dialog, note);
  show(dialog);
}
