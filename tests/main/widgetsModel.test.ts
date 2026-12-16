import { describe, expect, it } from "vitest";
import {
  hideAllPlan, needsRecreate, openMainLink, refusal, widgetMenuTemplate, widgetReceives, windowOps, type WidgetMenuItem,
} from "../../electron/features/widgetsModel";
import { IpcArgError, v } from "../../electron/ipc/validate";
import { defaultWidgetState, widgetCapabilities, type WidgetState } from "../../shared/widgets";

const state = (o: Partial<WidgetState> = {}): WidgetState => ({ ...defaultWidgetState(), open: true, ...o });
const x11 = widgetCapabilities("x11", "linux");
const wayland = widgetCapabilities("wayland", "linux");
const windows = widgetCapabilities("other", "win32");

describe("refusal", () => {
  it("lets each caller use its own channels", () => {
    expect(refusal("main", "data:create")).toBeNull();
    expect(refusal("widget", "timer:get")).toBeNull();
    expect(refusal("widget", "widgets:self")).toBeNull();
  });
  it("refuses a widget on an unflagged channel and the main window on a widget-only one", () => {
    expect(refusal("widget", "data:create")).toBe("Refused data:create: not available to widgets");
    expect(refusal("main", "widgets:show-menu")).toBe("Refused widgets:show-menu: only for widget windows");
    expect(refusal("widget", "no:such")).toMatch(/^Refused/);
  });
});

describe("widgetReceives", () => {
  it("sends data:changed only to widgets that list the collection", () => {
    expect(widgetReceives("data:changed", "tasks", { name: "tasks", items: [] })).toBe(true);
    expect(widgetReceives("data:changed", "clock", { name: "tasks", items: [] })).toBe(false);
    expect(widgetReceives("data:changed", "tasks", { name: "notes", items: [] })).toBe(false);
    expect(widgetReceives("data:changed", "tasks", undefined)).toBe(false);
  });
  it("sends flagged events to every widget, never unflagged ones", () => {
    expect(widgetReceives("settings:changed", "clock", {})).toBe(true);
    expect(widgetReceives("widgets:self-changed", "news", {})).toBe(true);
    expect(widgetReceives("widgets:changed", "clock", {})).toBe(false);
    expect(widgetReceives("app:deep-link", "clock", {})).toBe(false);
  });
});

describe("needsRecreate", () => {
  it("only when moving to or from the bottom layer", () => {
    expect(needsRecreate(state({ layer: "normal" }), state({ layer: "bottom" }))).toBe(true);
    expect(needsRecreate(state({ layer: "bottom" }), state({ layer: "top" }))).toBe(true);
    expect(needsRecreate(state({ layer: "normal" }), state({ layer: "top" }))).toBe(false);
    expect(needsRecreate(state({ layer: "bottom" }), state({ layer: "bottom", opacity: 0.5 }))).toBe(false);
  });
});

describe("windowOps", () => {
  it("maps a state onto window calls", () => {
    expect(windowOps(state({ layer: "top", locked: true, opacity: 0.6, allWorkspaces: true }), x11))
      .toEqual({ alwaysOnTop: true, movable: false, opacity: 0.6, allWorkspaces: true });
  });
  it("leaves what the platform cannot do", () => {
    expect(windowOps(state(), wayland)).toEqual({ alwaysOnTop: false, movable: true, opacity: null, allWorkspaces: null });
    expect(windowOps(state(), windows).allWorkspaces).toBeNull();
  });
});

describe("hideAllPlan", () => {
  it("opens the main window first when hiding with it closed", () => {
    expect(hideAllPlan(true, false)).toEqual({ openMainFirst: true, closeWindows: true, openMarked: false });
    expect(hideAllPlan(true, true)).toEqual({ openMainFirst: false, closeWindows: true, openMarked: false });
  });
  it("showing reopens the marked widgets and never needs the main window", () => {
    expect(hideAllPlan(false, false)).toEqual({ openMainFirst: false, closeWindows: false, openMarked: true });
  });
});

describe("openMainLink", () => {
  it("goes to the widget's demo, or home for Clock", () => {
    expect(openMainLink("tasks")).toEqual({ view: "app", appId: "tasks" });
    expect(openMainLink("system")).toEqual({ view: "app", appId: "system" });
    expect(openMainLink("clock")).toEqual({ view: "home" });
  });
});

const find = (items: WidgetMenuItem[], label: string): WidgetMenuItem | undefined => items.find((i) => i.label === label);

describe("widgetMenuTemplate", () => {
  it("has the layer submenu, the options, open, hide and quit", () => {
    const m = widgetMenuTemplate("tasks", state(), x11, "App");
    expect(m.map((i) => i.label ?? i.type)).toEqual([
      "Layer", "Lock position", "Show on all workspaces", "separator", "Open in App", "Hide widget", "separator", "Quit App",
    ]);
    expect(find(m, "Layer")?.submenu?.map((i) => [i.label, i.checked, i.enabled])).toEqual([
      ["Above other windows", false, true], ["Normal", true, true], ["Below other windows", false, true],
    ]);
    expect(find(m, "Quit App")?.action).toEqual({ kind: "quit" });
    expect(find(m, "Hide widget")?.action).toEqual({ kind: "hide" });
  });
  it("Clock opens the app itself", () => {
    expect(widgetMenuTemplate("clock", state(), x11, "App").some((i) => i.label === "Open App")).toBe(true);
  });
  it("checkboxes toggle", () => {
    const m = widgetMenuTemplate("clock", state({ locked: true, allWorkspaces: false }), x11, "App");
    expect(find(m, "Lock position")).toMatchObject({ checked: true, action: { kind: "lock", on: false } });
    expect(find(m, "Show on all workspaces")).toMatchObject({ checked: false, enabled: true, action: { kind: "allWorkspaces", on: true } });
  });
  it("disables what the platform cannot do", () => {
    const m = widgetMenuTemplate("clock", state(), wayland, "App");
    expect(find(m, "Layer")?.enabled).toBe(false);
    expect(find(m, "Show on all workspaces")?.enabled).toBe(false);
    const w = widgetMenuTemplate("clock", state(), windows, "App");
    expect(find(w, "Layer")?.submenu?.map((i) => i.enabled)).toEqual([true, true, false]);
  });
  it("a bottom widget shows all workspaces checked and fixed", () => {
    const m = widgetMenuTemplate("clock", state({ layer: "bottom", allWorkspaces: true }), x11, "App");
    expect(find(m, "Show on all workspaces")).toMatchObject({ checked: true, enabled: false });
  });
});

describe("v.number and v.optional", () => {
  it("number: finite numbers only", () => {
    expect(v.number(0.5, "#1")).toBe(0.5);
    for (const x of [NaN, Infinity, "1", null, undefined]) expect(() => v.number(x, "#1")).toThrow(IpcArgError);
  });
  it("optional: undefined passes, anything else is checked", () => {
    expect(v.optional(v.bool)(undefined, "#1")).toBeUndefined();
    expect(v.optional(v.bool)(true, "#1")).toBe(true);
    expect(() => v.optional(v.bool)(null, "#1")).toThrow(IpcArgError);
  });
});
