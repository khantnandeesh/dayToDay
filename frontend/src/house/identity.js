import { hash } from './kit';

/**
 * What makes a room itself. People find things again by remembering the place they were in, so every folder
 * gets a colour, paintings and a landmark of its own. They come from the folder's id alone:
 * renaming it, moving it or adding others beside it changes nothing.
 */
const COLORS = [
  { door: '#3f6f5c', wall: '#b3cbb9' }, // jade
  { door: '#5b3a4b', wall: '#cdb3bd' }, // plum
  { door: '#466a8a', wall: '#b9cbd9' }, // cool blue
  { door: '#8a9449', wall: '#d6d9b2' }, // wasabi
  { door: '#b4553a', wall: '#e8bea6' }, // persimmon
  { door: '#b08433', wall: '#ead2a0' }, // mustard
  { door: '#8f5f48', wall: '#ddc2ad' }, // clay
  { door: '#34404e', wall: '#aeb8c2' }, // ink
  { door: '#2f6a70', wall: '#a9c9ca' }, // teal
  { door: '#a05c67', wall: '#e4c1c2' }, // rose
  { door: '#5f6b42', wall: '#c6cbab' }, // olive
  { door: '#6f6496', wall: '#cbc4de' }, // lilac
];

/** Paintings, with how wide each is for its height. */
export const ART = {
  wave: 1.46, park: 1.492, bedroom: 1.277, lilies: 1.041, wheat: 1.693, rain: 1.288, apples: 1.252, bay: 1.248, cliff: 1.249,
  train: 1.333, fisherman: 1.446, sisters: 0.806, nets: 1.626, wind: 1.468, rock: 1.248, niagara: 1.29, boats: 1.255, bouquet: 0.679,
};

/** Something to stand on the cabinet, and something to stand in the corner. */
const STATUES = [
  ['whale', 0.36, -0.7], ['lion', 0.92, 0], ['elephant', 3.6, 0.5], ['horse', 1.75, 0.3], ['cat', 1.35, 0.4], ['chess', 0.95, 0.4], ['shark', 0.84, 0.9],
  ['seashell', 4.2, 0.4], ['lantern', 1.35, 0.2], ['boombox', 0.74, 0], ['suitcase', 0.62, 0], ['television', 0.84, 0], ['gnome', 0.68, 0.2],
];
const CORNERS = ['grandfather', 'rocker', 'chair-green', 'chair-grey', 'chair-oak', 'barrel', 'chair'];

const HALL = { door: '#3f6f5c', wall: null, art: ['park', 'rain', 'lilies'], statue: STATUES[0], corner: 'chair' };

export function identityOf(id) {
  if (id === 'hall') return HALL;
  if (!id) return { ...COLORS[0], art: ['wave', 'wheat', 'bedroom'], statue: ['whale', 0.36, -0.7], corner: 'grandfather' };
  const pick = (list, salt, step = 0) => list[(hash(`${salt}${id}${salt}`) + step) % list.length];
  const names = Object.keys(ART);
  return {
    ...pick(COLORS, 'colour'),
    art: [pick(names, 'art'), pick(names, 'art', 7), pick(names, 'art', 12)],
    statue: pick(STATUES, 'statue'),
    corner: pick(CORNERS, 'corner'),
  };
}
