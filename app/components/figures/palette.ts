// The colours figures draw with, on the lesson's paper (#fffaf3).
//
// Text in a figure is always ink: a label names a mark, the mark carries the colour. The three functional colours
// were checked as a set on this surface (lightness, chroma, contrast of at least 3:1, and every pair told apart under
// protan, deutan and tritan colour vision as well as full colour vision); a colour added later is checked with them
// before it ships. Colour is never the only way to tell two things apart: marks differ in weight, dash or label too.

/** Lesson text, and what a figure writes in words. */
export const INK = '#24231f'
/** Quieter text: axis numbers, notes. 5.2:1 on the paper. */
export const SOFT = '#6d6b62'
/** Axis lines and a figure's starting position: there, but behind the data. */
export const AXIS = '#a3957d'
/** Grid lines. */
export const GRID = '#ece2d0'
/** The lesson's paper, for halos and knocked-out marks. */
export const PAPER = '#fffaf3'

/** What the figure is about: the curve, the path taken, the level curves. Lyceo's green, with enough colour to read as one. */
export const GREEN = '#14704c'
/** A second thing set against the first. */
export const BLUE = '#2a78d6'
/** Where to look now: the step being taken, the direction being shown. */
export const ORANGE = '#e2621f'
