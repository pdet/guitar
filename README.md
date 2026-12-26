# Emberstring

Learn acoustic guitar by the campfire. Notes roll out of the fire along a giant guitar
neck, you play them on your real guitar, and the browser listens through the microphone.

Eight modules go from holding the guitar for the first time to fingerstyle pieces, and you can add
your own songs from MP3 files.

## Run it

    npm install
    npm run dev

Open the address it prints. The microphone only works on `localhost` or over `https`.
Headphones are recommended, so the microphone hears the guitar and not the band.

    npm test         # note detection, game rules, course content
    npm run build    # type check and production build in dist/

## Module 1

| # | Lesson | New |
|---|--------|-----|
| 1 | Meet your guitar | Posture, parts, microphone check |
| 2 | Get in tune | Tuner for all six strings |
| 3 | Three open strings | G, B, E at your own pace |
| 4 | Count to four | Playing in time; measures your sound delay |
| 5 | First finger down | C and F |
| 6 | Reach with the ring finger | D and high G |
| 7 | The five-note walk | C to G, with the band |
| 8 | Ode to Joy: the tune | Lines one and two, dotted rhythm |
| 9 | Ode to Joy: the bridge | Eighth-note pairs, low G |
| 10 | Light the fire | The full song at 60, 80 or 100% speed |

Notes either **wait** at the line until played, or keep moving to the **beat**.

Nothing is locked: pick any lesson or exercise on the trail, jump between exercises with the dots
on a lesson card, and skip whatever you like. Flames are only given for what you actually play.

## Your own songs

Songs, then "Add a song", takes an MP3 (or any sound file the browser can read). The app works out
tempo, bars, chords, tune and strumming pattern on your computer; nothing is uploaded.

- **Tempo and bars** (`src/import/rhythm.ts`) are searched together with the places where the chords
  change. Strumming off the beat repeats almost as well at two thirds of its real speed, and only the
  chord changes tell the two apart.
- **Strumming** (`src/import/strumming.ts`) is one bar of strokes, for example `d.du.udu`: down on the
  beat, up in between, and a dot where the hand swings past the strings. Click the arrows to change it.
- **Lyrics** (`src/import/lyrics.ts`) are pasted by you and stay in the browser. A chord sheet, with
  chords above the words, is laid along the recording by its chords. An `.lrc` file brings its own
  times. Plain words can be tapped in time.

When the analysis gets better, raise `ANALYSIS` in `src/import/song.ts`: songs that were added before
then offer to listen again.

## How it listens

`public/capture-worklet.js` copies microphone samples off the audio thread, and
`src/audio/detector.ts` analyses them in a worker. For every pluck it combines two measurements:
the dominant pitch just after the attack, and which notes gained energy across it. The second one
keeps it reliable while other strings are still ringing. Nothing is recorded or uploaded.

A light up-stroke across a chord that still rings hardly makes the sound louder. It is told from a
chord that just rings on by its treble: a pick brings it back, a ringing chord only loses it.

Headphones are best, but speakers work. The app keeps its own sound out of the microphone in two ways:

- Clicks and shaker (`src/audio/sounds.ts`) live above 6.6 kHz, and the detector only listens below 5 kHz.
- The band is subtracted (`src/audio/echo.ts`). Before the first exercise a short brush sound teaches the
  app how its own sound travels through the speakers and the room. This also measures the sound delay.
  It checks again after headphones are plugged in or the volume changes a lot, or from Settings.

If nothing is heard on a Mac, open the microphone menu in the menu bar and choose Standard:
Voice Isolation removes guitars.

## Where things are

- `src/course/module1.ts` and its neighbours: lessons, texts and charts. Start here to add content.
- `src/import/`: from a sound file to something you can play.
- `src/course/chart.ts`: the note format, for example `E4 E4 F4 G4 | E4. D4_ D4-`.
- `src/game/session.ts`: timing, scoring and wait mode. No audio or graphics.
- `src/audio/`: detector, echo cancelling, synth, band and microphone.
- `src/scene/`: Three.js world, highway and guitar model.
- `src/ui/`: screens and HUD.
