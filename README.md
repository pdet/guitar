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

**Play your own songs.** Add an MP3 and the game works out the chords, the tune, the tempo and the
strumming pattern. Play along with the recording, slow it down, practice one part at a time, change the
pattern, or use a capo to get easier chords. Paste the lyrics or search for them, and they follow the
music.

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

Open the address it prints and allow the microphone. Headphones work best, but speakers are fine too:
the game filters its own sound out of what it hears.

**It does not hear you on a Mac?** Open the microphone menu in the menu bar and choose Standard. Voice
Isolation removes guitars.

Everything happens on your computer. Your playing is not recorded, and your songs are not uploaded. Only
when you search for lyrics, the title and artist you typed go to [lrclib.net](https://lrclib.net).
