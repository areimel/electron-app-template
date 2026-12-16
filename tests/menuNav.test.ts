import { describe, expect, it } from "vitest";
import { edgeIndex, flyoutSide, isActionable, stepIndex, type MenuItem } from "../renderer/components/common/menuNav";

const item = (id: string, disabled?: boolean): MenuItem => ({ kind: "item", id, label: id, disabled, onSelect() {} });
const sep: MenuItem = { kind: "separator" };
const sub = (id: string): Extract<MenuItem, { kind: "submenu" }> => ({ kind: "submenu", id, label: id, items: [item("x")] });

describe("isActionable", () => {
  it("is false for separators and disabled rows", () => {
    expect(isActionable(sep)).toBe(false);
    expect(isActionable(item("a", true))).toBe(false);
    expect(isActionable(item("a"))).toBe(true);
    expect(isActionable(sub("s"))).toBe(true);
    expect(isActionable({ ...sub("s"), disabled: true })).toBe(false);
  });
});

describe("stepIndex", () => {
  const items = [item("a"), sep, item("b", true), item("c"), sep];

  it("skips separators and disabled items and wraps", () => {
    expect(stepIndex(items, 0, 1)).toBe(3);
    expect(stepIndex(items, 3, 1)).toBe(0);
    expect(stepIndex(items, 0, -1)).toBe(3);
    expect(stepIndex(items, 3, -1)).toBe(0);
  });

  it("starts from the ends when nothing is active", () => {
    expect(stepIndex(items, -1, 1)).toBe(0);
    expect(stepIndex(items, -1, -1)).toBe(3);
  });

  it("returns -1 when nothing is actionable", () => {
    expect(stepIndex([sep, item("a", true)], 0, 1)).toBe(-1);
    expect(stepIndex([], -1, 1)).toBe(-1);
  });
});

describe("edgeIndex", () => {
  it("finds the first and last actionable", () => {
    const items = [sep, item("a", true), item("b"), item("c"), item("d", true), sep];
    expect(edgeIndex(items, "first")).toBe(2);
    expect(edgeIndex(items, "last")).toBe(3);
    expect(edgeIndex([sep], "first")).toBe(-1);
  });
});

describe("flyoutSide", () => {
  it("prefers the right, falls back to the left, then to the roomier side", () => {
    expect(flyoutSide({ left: 100, right: 300 }, 240, 1280)).toBe("right");
    expect(flyoutSide({ left: 900, right: 1100 }, 240, 1280)).toBe("left");
    // Neither fits: 400 px wide viewport, 300 px panel. Room: right 120, left 80.
    expect(flyoutSide({ left: 80, right: 280 }, 300, 400)).toBe("right");
    expect(flyoutSide({ left: 120, right: 320 }, 300, 400)).toBe("left");
  });
});
