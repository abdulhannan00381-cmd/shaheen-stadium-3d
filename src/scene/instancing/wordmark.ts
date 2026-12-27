import { TIERS } from '../../lib/stadium/spec';

/**
 * Rows count from the front row of the letters. They start above the stairway openings (rows 7 to 10), which would cut holes in them.
 * `pitch` is half a block of the East Stand, so the word fills P, AK, IS, TA, N and every aisle runs through a gap between letters.
 */
export const WORDMARK = { text: 'PAKISTAN', pitch: 10.8, width: 16 * TIERS.upper.seatPitch, rowFrom: 11, rowTo: 24 } as const;

/** Block capitals, 16 seats wide and 13 rows tall, top row first. Strokes are four seats, or three rows, about 2.1 to 2.4 m. */
const GLYPHS: Record<string, string> = {
  P: '###############. ################ ################ ####........#### ####........#### ################ ################ ###############. ####............ ####............ ####............ ####............ ####............',
  A: '.##############. ################ ################ ####........#### ####........#### ################ ################ ################ ####........#### ####........#### ####........#### ####........#### ####........####',
  K: '####......###### ####.....######. ####....######.. ####...######... ####..######.... ###########..... ##########...... ###########..... ####..######.... ####...######... ####....######.. ####.....######. ####......######',
  I: '...##########... ...##########... ...##########... ......####...... ......####...... ......####...... ......####...... ......####...... ......####...... ......####...... ...##########... ...##########... ...##########...',
  S: '.##############. ################ ################ ####............ ####............ ###############. ################ .############### ............#### ............#### ################ ################ .##############.',
  T: '################ ################ ################ ......####...... ......####...... ......####...... ......####...... ......####...... ......####...... ......####...... ......####...... ......####...... ......####......',
  N: '#####.......#### ######......#### #######.....#### ########....#### #########...#### ####.#####..#### ####..#####.#### ####...######### ####....######## ####.....####### ####......###### ####.......##### ####........####',
};

/** Whether a seat is part of the lettering: `x` metres from the word's centre (+ = reader's right), row number. A seat is either colour, never between. */
export function wordmarkSampler(): (x: number, row: number) => boolean {
  const { text, pitch, width, rowFrom, rowTo } = WORDMARK, glyphs = [...text].map((c) => GLYPHS[c].split(' '));
  return (x, row) => {
    if (row < rowFrom || row >= rowTo) return false;
    const at = x / pitch + text.length / 2, i = Math.floor(at), line = glyphs[i]?.[rowTo - 1 - row];
    if (!line) return false;
    const u = ((at - i - 0.5) * pitch) / width + 0.5;
    return u >= 0 && u < 1 && line[Math.floor(u * line.length)] === '#';
  };
}
