import { hash } from './kit';

/**
 * What makes a room itself. People find things again by remembering the place they were in, so every folder
 * gets a colour, paintings and a landmark of its own. They come from the folder's id alone:
 * renaming it, moving it or adding others beside it changes nothing. Keep these lists as they are, or rooms people know will change.
 */
const COLORS = [
  { door: '#1f6466', wall: '#a8cfca' }, // peacock
  { door: '#2f4f86', wall: '#b4c6e0' }, // indigo
  { door: '#c98a1e', wall: '#f0d596' }, // marigold
  { door: '#a94a2f', wall: '#eabb9f' }, // terracotta
  { door: '#a8325a', wall: '#ecc0cb' }, // rani pink
  { door: '#5f6e2c', wall: '#d2d6a4' }, // mehendi
  { door: '#cf6a24', wall: '#f3c79e' }, // kesar
  { door: '#573255', wall: '#d0b8d0' }, // brinjal
  { door: '#8c2f28', wall: '#e5b3a5' }, // sindoor
  { door: '#3c7d56', wall: '#b9d8be' }, // parrot green
  { door: '#7a5230', wall: '#e2cba8' }, // sandalwood
  { door: '#3f6d8f', wall: '#b9d4e4' }, // monsoon
];

/** Paintings, with how wide each is for its height. */
export const ART = {
  cows: 1.22, elephant: 1.048, holi: 1.379, hoopoe: 0.654, forest: 1.044, monsoon: 0.727, monkey: 1.233, cowherds: 1.453, flowers: 0.697,
  bower: 1.379, swing: 0.641, goat: 0.67, friends: 1.61, picnic: 0.612, lotus: 0.712, govardhan: 0.726, deer: 0.712, procession: 0.74,
};

/** Something to stand on the cabinet, and something to stand in the corner. */
const STATUES = [
  ['elephant', 3.6, 0.5], ['kalash', 1.25, 0], ['lion', 0.92, 0], ['tabla', 1.35, 0.2], ['horse', 1.75, 0.3], ['samai', 0.55, 0], ['pottery', 1, 0],
  ['lota', 2.3, 0], ['ewer', 0.95, 0.5], ['chess', 0.95, 0.4], ['seashell', 4.2, 0.4], ['cat', 1.35, 0.4], ['pot', 1.3, 0],
];
const CORNERS = ['matkas', 'rocker', 'samai', 'chair-oak', 'grandfather', 'basket', 'chair'];

const HALL = { door: '#1f6466', wall: null, art: ['cows', 'cowherds', 'forest'], statue: STATUES[0], corner: 'chair' };

export function identityOf(id) {
  if (id === 'hall') return HALL;
  if (!id) return { ...COLORS[0], art: ['elephant', 'holi', 'hoopoe'], statue: STATUES[0], corner: 'grandfather' };
  const pick = (list, salt, step = 0) => list[(hash(`${salt}${id}${salt}`) + step) % list.length];
  const names = Object.keys(ART);
  return {
    ...pick(COLORS, 'colour'),
    art: [pick(names, 'art'), pick(names, 'art', 7), pick(names, 'art', 12)],
    statue: pick(STATUES, 'statue'),
    corner: pick(CORNERS, 'corner'),
  };
}
