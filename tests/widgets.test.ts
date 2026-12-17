import { describe, expect, it } from "vitest";
import {
  canUseCollection, defaultWidgetState, effectiveState, healWidgetPatch, healWidgetsFile, isWidgetId, MIN_OPACITY,
  WIDGET_IDS, WIDGETS, WIDGETS_FILE_VERSION, widgetCapabilities,
} from "../shared/widgets";

const def = defaultWidgetState();

describe("healWidgetsFile", () => {
  it("gives defaults for garbage", () => {
    for (const raw of [null, undefined, 5, "x", [], {}]) {
      const f = healWidgetsFile(raw);
      expect(f.version).toBe(WIDGETS_FILE_VERSION);
      expect(f.hidden).toBe(false);
      for (const id of WIDGET_IDS) expect(f.items[id]).toEqual(def);
    }
  });
  it("drops unknown ids and defaults missing ones", () => {
    const f = healWidgetsFile({ version: 1, hidden: true, items: { clock: { ...def, open: true }, bogus: { open: true } } });
    expect(Object.keys(f.items).sort()).toEqual([...WIDGET_IDS].sort());
    expect(f.hidden).toBe(true);
    expect(f.items.clock.open).toBe(true);
    expect(f.items.timer).toEqual(def);
  });
  it("gives defaults for a newer version", () => {
    const f = healWidgetsFile({ version: 2, hidden: true, items: { clock: { ...def, open: true } } });
    expect(f.hidden).toBe(false);
    expect(f.items.clock).toEqual(def);
  });
  it("nulls a bad or half position and repairs bad fields", () => {
    const f = healWidgetsFile({ version: 1, items: {
      clock: { open: true, x: "a", y: 3 }, timer: { x: 10, y: Infinity }, system: { x: 10.4, y: -20 },
      tasks: { layer: "sideways", opacity: 9, locked: "yes" }, news: "nope" } });
    expect(f.items.clock).toMatchObject({ open: true, x: null, y: null });
    expect(f.items.timer).toMatchObject({ x: null, y: null });
    expect(f.items.system).toMatchObject({ x: 10, y: -20 });
    expect(f.items.tasks).toMatchObject({ layer: "normal", opacity: 1, locked: false });
    expect(f.items.news).toEqual(def);
  });
});

describe("healWidgetPatch", () => {
  it("keeps valid keys and drops the rest", () => {
    expect(healWidgetPatch({ layer: "top", locked: true, allWorkspaces: false, open: true, x: 3 }))
      .toEqual({ layer: "top", locked: true, allWorkspaces: false });
    expect(healWidgetPatch({ layer: "x", locked: 1, opacity: "0.5" })).toEqual({});
    expect(healWidgetPatch(null)).toEqual({});
  });
  it("clamps opacity", () => {
    expect(healWidgetPatch({ opacity: 0 }).opacity).toBe(MIN_OPACITY);
    expect(healWidgetPatch({ opacity: 5 }).opacity).toBe(1);
    expect(healWidgetPatch({ opacity: 0.6 }).opacity).toBe(0.6);
    expect(healWidgetPatch({ opacity: NaN })).toEqual({});
  });
});

describe("widgetCapabilities", () => {
  it("Wayland: nothing, with the reason", () => {
    const c = widgetCapabilities("wayland", "linux");
    expect([c.layerTop, c.layerBottom, c.position, c.opacity, c.allWorkspaces]).toEqual([false, false, false, false, false]);
    expect(c.reason).toMatch(/X11/);
  });
  it("X11 and macOS: everything", () => {
    for (const c of [widgetCapabilities("x11", "linux"), widgetCapabilities("other", "darwin")]) {
      expect([c.layerTop, c.layerBottom, c.position, c.opacity, c.allWorkspaces]).toEqual([true, true, true, true, true]);
      expect(c.reason).toBeNull();
    }
  });
  it("Windows: no bottom layer, no all workspaces", () => {
    const c = widgetCapabilities("other", "win32");
    expect([c.layerTop, c.layerBottom, c.position, c.opacity, c.allWorkspaces]).toEqual([true, false, true, true, false]);
    expect(c.reason).toBeTruthy();
  });
});

describe("effectiveState", () => {
  const set = { ...def, layer: "top" as const, opacity: 0.5, allWorkspaces: true, locked: true };
  it("keeps everything where it is available", () => {
    expect(effectiveState(set, widgetCapabilities("x11", "linux"))).toEqual(set);
  });
  it("falls back to normal, 1 and false where unavailable", () => {
    expect(effectiveState(set, widgetCapabilities("wayland", "linux")))
      .toEqual({ ...set, layer: "normal", opacity: 1, allWorkspaces: false });
    expect(effectiveState({ ...set, layer: "bottom" }, widgetCapabilities("other", "win32")).layer).toBe("normal");
  });
  it("bottom forces all workspaces", () => {
    expect(effectiveState({ ...set, layer: "bottom", allWorkspaces: false }, widgetCapabilities("x11", "linux")).allWorkspaces).toBe(true);
  });
  it("does not touch position or open", () => {
    const s = { ...set, open: true, x: 4, y: 5 };
    expect(effectiveState(s, widgetCapabilities("wayland", "linux"))).toMatchObject({ open: true, x: 4, y: 5, locked: true });
  });
});

describe("registry helpers", () => {
  it("WIDGETS is keyed by id with sane sizes", () => {
    for (const id of WIDGET_IDS) {
      expect(WIDGETS[id].id).toBe(id);
      expect(WIDGETS[id].width).toBeGreaterThanOrEqual(220);
      expect(WIDGETS[id].width).toBeLessThanOrEqual(320);
    }
    expect(WIDGETS.clock.appId).toBeNull();
  });
  it("isWidgetId", () => {
    expect(isWidgetId("clock")).toBe(true);
    expect(isWidgetId("notes")).toBe(false);
    expect(isWidgetId(3)).toBe(false);
  });
  it("canUseCollection follows the widget's list", () => {
    expect(canUseCollection("tasks", "tasks")).toBe(true);
    expect(canUseCollection("tasks", "notes")).toBe(false);
    expect(canUseCollection("clock", "tasks")).toBe(false);
    expect(canUseCollection("news", "snippets")).toBe(false);
  });
});
