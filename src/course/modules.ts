import { MODULE_1, SONG, type Lesson } from './module1';
import { MODULE_2 } from './module2';
import { MODULE_3 } from './module3';
import { MODULE_4 } from './module4';
import { MODULE_5 } from './module5';
import { MODULE_6 } from './module6';
import { MODULE_7 } from './module7';
import { MODULE_8 } from './module8';

export interface Module {
  id: string;
  name: string;
  lessons: Lesson[];
  /** Shown when the last lesson is finished. */
  finale: { title: string; text: string };
}

export const MODULES: Module[] = [
  {
    id: 'm1',
    name: 'First fire',
    lessons: MODULE_1,
    finale: {
      title: 'You played your first song',
      text: `That was ${SONG.title}, start to finish, on a real guitar. Play it again tomorrow. It will already feel easier.`,
    },
  },
  {
    id: 'm2',
    name: 'Open chords',
    lessons: MODULE_2,
    finale: {
      title: 'You played a whole song with chords',
      text: 'Nine chords, two songs. With these you can already accompany hundreds of others. Try some from “Your songs”.',
    },
  },
  {
    id: 'm3',
    name: 'Rhythm',
    lessons: MODULE_3,
    finale: {
      title: 'You have the rhythm',
      text: 'Up, down, waltz, shuffle and blues. From here on, people will start to tap their feet.',
    },
  },
  {
    id: 'm4',
    name: 'First position',
    lessons: MODULE_4,
    finale: {
      title: 'You know your way around down here',
      text: 'All six strings, two scales and three old tunes. That was Greensleeves, more than four centuries old and played by you.',
    },
  },
  {
    id: 'm5',
    name: 'Fingerpicking',
    lessons: MODULE_5,
    finale: {
      title: 'One guitar, three voices',
      text: 'Bass, harmony and tune at the same time. That is what solo guitar is about.',
    },
  },
  {
    id: 'm6',
    name: 'Barre chords',
    lessons: MODULE_6,
    finale: {
      title: 'No chord can scare you now',
      text: 'Two shapes and one flat finger give you every major and minor chord there is.',
    },
  },
  {
    id: 'm7',
    name: 'Up the neck',
    lessons: MODULE_7,
    finale: {
      title: 'You played a solo',
      text: 'Hammers, pulls, slides and the blue note. Now switch on a blues in A and make up your own.',
    },
  },
  {
    id: 'm8',
    name: 'Concert pieces',
    lessons: MODULE_8,
    finale: {
      title: 'You finished the course',
      text: 'From one open string to the Romance. From here on there is only music to play. Bring your own songs, and keep the fire going.',
    },
  },
];
