/** Virtual screen the game is laid out in; it is scaled to fit the window. */
export const VIEW_W = 360;
/** Height range of the virtual screen. Taller phones get a taller view (up to MAX) instead of empty bands. */
export const MIN_VIEW_H = 780;
export const MAX_VIEW_H = 840;
/** Current virtual height; live binding, updated by fitViewHeight on resize. */
export let VIEW_H = MIN_VIEW_H;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Pick the virtual height that matches the screen's aspect ratio (clamped). Returns the new height. */
export function fitViewHeight(screenW: number, screenH: number): number {
  VIEW_H = Math.max(MIN_VIEW_H, Math.min(MAX_VIEW_H, Math.round((VIEW_W * screenH) / screenW)));
  return VIEW_H;
}

// Fixed layout of the main screen (top to bottom). The bottom nav sticks to VIEW_H; extra height opens up above it.
export const TOP_BAR: Rect = { x: 0, y: 0, w: VIEW_W, h: 46 };
export const STORY_CARD: Rect = { x: 12, y: 50, w: VIEW_W - 24, h: 92 };
export const RANDOM_CARDS_Y = 148;
export const RANDOM_CARD_H = 126;
export const RANDOM_CARD_GAP = 6;
export const CELL = 56;
/** Top of the station row; the normal grid starts one cell below. */
export const BOARD_Y = 280;
/** Top of the normal 6x7 grid (it ends at GRID_Y + 7 * CELL = 728). */
export const GRID_Y = BOARD_Y + CELL;
export const BOARD_X = (VIEW_W - 6 * CELL) / 2;
export const NAV_H = 50;

/** The three random order cards share the width with equal margins and gaps. */
export function randomCardRect(i: number): Rect {
  const w = (VIEW_W - 24 - RANDOM_CARD_GAP * 2) / 3;
  return { x: 12 + i * (w + RANDOM_CARD_GAP), y: RANDOM_CARDS_Y, w, h: RANDOM_CARD_H };
}

/** Bottom navigation bar (recipes, warehouse, shop). */
export function navRect(): Rect {
  return { x: 12, y: VIEW_H - NAV_H + 2, w: VIEW_W - 24, h: NAV_H - 6 };
}
