import { describe, expect, it } from "vitest";
import { getTooltipPosition } from "./SpotlightOverlay";

describe("Kai tutorial tooltip positioning", () => {
  it("uses a visible corner when the target is missing", () => {
    const p = getTooltipPosition(null, 320, 220, 1680, 920);
    expect(p.left).toBeGreaterThanOrEqual(12);
    expect(p.top).toBeGreaterThanOrEqual(12);
    expect(p.left + 320).toBeLessThanOrEqual(1668);
    expect(p.top + 220).toBeLessThanOrEqual(908);
  });
  it("keeps the coachmark inside desktop and mobile viewports", () => {
    for (const [vw, vh] of [[1680, 920], [375, 667], [320, 568]]) {
      const width = Math.min(320, vw - 24), height = 220;
      for (const rect of [null, { top: 0, left: 0, width: 60, height: 30 }, { top: vh - 35, left: vw - 40, width: 40, height: 35 }]) {
        for (const direction of ["top", "bottom", "left", "right"] as const) {
          const p = getTooltipPosition(rect, width, height, vw, vh, direction);
          expect(p.left).toBeGreaterThanOrEqual(12);
          expect(p.top).toBeGreaterThanOrEqual(12);
          expect(p.left + width).toBeLessThanOrEqual(vw - 12);
          expect(p.top + height).toBeLessThanOrEqual(vh - 12);
        }
      }
    }
  });
});
