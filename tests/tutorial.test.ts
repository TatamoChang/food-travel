import { describe, expect, it } from "vitest";
import { MAX_VIEW_H, MIN_VIEW_H, VIEW_W, fitViewHeight } from "../src/render/layout";
import { TUTORIAL_STEPS, stepTarget, unseenSteps } from "../src/render/tutorialSteps";

describe("tutorial", () => {
  it("has unique step ids, starting with a welcome and ending with a send-off", () => {
    const ids = TUTORIAL_STEPS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids[0]).toBe("welcome");
    expect(ids[ids.length - 1]).toBe("done");
  });

  it("shows everything the first time, only unseen steps later, nothing once all are seen", () => {
    expect(unseenSteps([])).toHaveLength(TUTORIAL_STEPS.length);
    const allButOne = TUTORIAL_STEPS.map((s) => s.id).filter((id) => id !== "drops");
    expect(unseenSteps(allButOne).map((s) => s.id)).toEqual(["drops"]);
    expect(unseenSteps(TUTORIAL_STEPS.map((s) => s.id))).toEqual([]);
  });

  it("keeps highlight targets inside the view at every supported height", () => {
    for (const h of [MIN_VIEW_H, MAX_VIEW_H]) {
      fitViewHeight(360, h * 1); // a 360-wide screen of that height
      for (const s of TUTORIAL_STEPS) {
        const t = stepTarget(s);
        if (!t) continue;
        expect(t.x, s.id).toBeGreaterThanOrEqual(0);
        expect(t.y, s.id).toBeGreaterThanOrEqual(0);
        expect(t.x + t.w, s.id).toBeLessThanOrEqual(VIEW_W);
        expect(t.y + t.h, s.id).toBeLessThanOrEqual(h);
      }
    }
  });
});
