# Emberstring

Learn acoustic guitar by the campfire. Notes roll out of the fire along a giant guitar neck, you play
them on your real guitar, and the game listens through your microphone.

![Playing Ode to Joy: notes roll down the guitar neck from the campfire, and the game shows what it hears](docs/ode-to-joy.jpg)

## What you can do

**Start from zero.** The first lesson shows you how to hold the guitar. By the end of the first module
you play Ode to Joy from start to finish.

**Tune your guitar.** The tuner takes you through all six strings.

**Hear whether you got it right.** The game tells you which note or chord it hears, and what to change
when it was a different one: another string, another fret, too early, too late.

**Learn at your pace.** Notes can wait until you play them, or keep moving to the beat. Many pieces come
at several speeds, and you can listen to them first.

**Skip to whatever you like.** Nothing is locked. Open any lesson or exercise, in any order.

**Strum real patterns.** The strings run from left to right, and arrows across them show when to strum
down, when to strum up, and which strings to hit. The pick swings along, also past the strings on the
beats where you leave them out. Below you see how to hold the chord and which one comes next.

![Strumming four chords: arrows across the strings show down and up strums, with chord pictures below](docs/strumming.jpg)

**Set strum difficulty.** Choose Easy, Medium or Hard in Settings or on a song's Chords screen
with “With the song” selected. Easy accepts strums 25% farther from the beat, and Hard shortens the
usual window by 40%. Medium keeps the original timing. The setting is shared across songs and
lessons. Single notes, note-by-note practice and the strumming pattern stay the same.

**Play your own songs.** Add an MP3 and the game works out the chords, the tune, the tempo and the
strumming pattern. Play along with the recording, slow it down, practice one part at a time, change the
pattern, or use a capo to get easier chords. Paste the lyrics or search for them, and they follow the
music.

**Play along with YouTube.** Choose Songs → YouTube link and paste a video URL. Open the saved song
to watch it or use Open on YouTube if embedding is disabled. Choose Attach audio to add your own
recording for chord and melody practice. The video stays available under Video.

**Import public-domain audio locally.** When both the music and the recording are public domain
and you have permission to download them, check the confirmation box and choose Import and analyze.
This works for new links and saved videos. The app relies on your confirmation and cannot verify rights.
The local server asks YouTube for one M4A audio stream (8 seconds to 12 minutes, up to 24 MiB).
If no compatible stream is available, you can still save the link or attach audio yourself.

**Sing along by the fire.** On YouTube audio imports, leave Find synced lyrics checked to look
up timed words by title and artist on LRCLIB. For local audio files, enable this on the Songs screen
before choosing or dropping a file. When timed lyrics are found, Emberstring automatically matches
them to the vocals using the English voice model. Choose Skip sync to use the supplied times.
If there is no reliable match, the original timing stays in place. The words appear above the
campfire in Play and Listen.
For an existing song or a missing match, open Find lyrics or paste your own words under Add lyrics.

**Correct lyrics that are out of sync.** Open a song with timed English lyrics, expand Lyrics,
and choose Auto-sync lyrics. It compares the existing words with the voice on this recording
and adjusts timing through the song. Choose Restore original timing to undo it. If the vocals
are buried or the words differ, try tapping a line or two instead. No audio or lyrics leave
the browser during alignment.

**Play left-handed.** One switch in the settings turns everything around.

## The course

| Module | You learn | You finish with |
|--------|-----------|-----------------|
| 1. First fire | Your first notes, playing in time | Ode to Joy |
| 2. Open chords | Em, Am, E, C, G, D, A and Dm, and changing between them | When the Saints |
| 3. Rhythm | Down and up, waltz, shuffle, blues, the capo | House of the Rising Sun |
| 4. First position | Every note on the first frets, two scales | Greensleeves |
| 5. Fingerpicking | Thumb and fingers, Travis picking | Scarborough Fair |
| 6. Barre chords | Power chords, the big F, chords in every key | Auld Lang Syne |
| 7. Up the neck | Hammer-ons, pull-offs, slides, the blues scale | Ember Blues, your first solo |
| 8. Concert pieces | Fast notes, bell tones, a jig, a canon, a minuet | Romance |

## Start playing

You need a guitar, a microphone (the one in your laptop is fine) and [Node.js](https://nodejs.org).

    npm install
    npm run dev

For optional lyric alignment, run `npm run setup:lyrics` once before starting or building the app.
This downloads the [quantized English Wav2Vec2 model](https://huggingface.co/Xenova/wav2vec2-base-960h)
(95 MB, Apache 2.0) into the local public directory and verifies its checksum. It loads when a new song has matching
timed lyrics or you choose Auto-sync lyrics.

For optional YouTube audio imports, install [yt-dlp](https://github.com/yt-dlp/yt-dlp) on your PATH
or run these commands in the project folder on macOS or Linux with Python 3.10+ and Node 22.13+.

    python3 -m venv .venv-ytdlp
    .venv-ytdlp/bin/python -m pip install -U 'yt-dlp[default]'

Use the local HTTP address from `npm run dev` or `npm run preview` after a build.
A static copy of the site has no local import server.

Open the address it prints and allow the microphone. Headphones work best, but speakers are fine too:
the game filters its own sound out of what it hears.

**It does not hear you on a Mac?** Open the microphone menu in the menu bar and choose Standard. Voice
Isolation removes guitars.

Your playing is not recorded. Audio files are analyzed locally and stay in this browser.
Searching for lyrics sends the title and artist to [lrclib.net](https://lrclib.net).
Leaving the title blank for a YouTube link requests the title from YouTube. Opening the video loads
the YouTube player. Importing audio also sends the video ID to YouTube through local yt-dlp.
