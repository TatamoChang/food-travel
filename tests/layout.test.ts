import { describe, expect, it } from "vitest";
import { CELL, GRID_Y, MAX_VIEW_H, MIN_VIEW_H, STORY_CARD, VIEW_W, fitViewHeight, navRect, randomCardRect } from "../src/render/layout";

describe("layout", () => {
  it("view height follows the screen's aspect ratio within 780-840", () => {
    expect(fitViewHeight(360, 720)).toBe(MIN_VIEW_H); // 2:1 is shorter than the minimum
    expect(fitViewHeight(390, 844)).toBe(MIN_VIEW_H); // iPhone 14: 779, just under the minimum
    expect(fitViewHeight(412, 915)).toBe(800); // common Android
    expect(fitViewHeight(360, 1000)).toBe(MAX_VIEW_H);
  });

  it("random order cards have equal side margins and gaps", () => {
    const cards = [0, 1, 2].map(randomCardRect);
    expect(cards[0].x).toBe(STORY_CARD.x);
    expect(cards[2].x + cards[2].w).toBeCloseTo(VIEW_W - 12);
    expect(cards[1].x - (cards[0].x + cards[0].w)).toBeCloseTo(cards[2].x - (cards[1].x + cards[1].w));
  });

  it("the bottom nav never overlaps the board, at any height", () => {
    const gridBottom = GRID_Y + 7 * CELL;
    for (const h of [MIN_VIEW_H, 800, MAX_VIEW_H]) {
      fitViewHeight(360, h);
      const nav = navRect();
      expect(nav.y).toBeGreaterThanOrEqual(gridBottom);
      expect(nav.y + nav.h).toBeLessThanOrEqual(h);
      expect(nav.h).toBeGreaterThanOrEqual(44);
    }
  });
});
