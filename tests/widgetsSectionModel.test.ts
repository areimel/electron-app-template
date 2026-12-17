import { describe, expect, it } from "vitest";
import { defaultWidgetState, widgetCapabilities } from "../shared/widgets";
import { hideAllLabel, layerOptions, opacityText, widgetControls } from "../renderer/settings/widgetsSectionModel";

const x11 = widgetCapabilities("x11", "linux");
const wayland = widgetCapabilities("wayland", "linux");
const windows = widgetCapabilities("x11", "win32");

describe("widgetControls", () => {
  it("enables everything where the system allows it", () => {
    const c = widgetControls({ ...defaultWidgetState(), opacity: 0.7 }, x11);
    expect(c.layer.disabled).toBe(false);
    expect(c.locked.disabled).toBe(false);
    expect(c.opacity).toEqual({ value: 0.7, disabled: false, text: "70%" });
    expect(c.allWorkspaces).toEqual({ value: false, disabled: false });
    expect(c.layer.options.map((o) => o.label)).toEqual(["Above", "Normal", "Below"]);
  });
  it("shows all workspaces on and fixed for a bottom widget", () => {
    const c = widgetControls({ ...defaultWidgetState(), layer: "bottom", allWorkspaces: false }, x11);
    expect(c.layer.value).toBe("bottom");
    expect(c.allWorkspaces).toEqual({ value: true, disabled: true });
  });
  it("disables and flattens everything on Wayland", () => {
    const c = widgetControls({ ...defaultWidgetState(), layer: "top", locked: true, opacity: 0.5, allWorkspaces: true }, wayland);
    expect(c.layer).toMatchObject({ value: "normal", disabled: true });
    expect(c.locked).toEqual({ value: true, disabled: false });
    expect(c.opacity).toEqual({ value: 1, disabled: true, text: "100%" });
    expect(c.allWorkspaces).toEqual({ value: false, disabled: true });
  });
  it("drops the layers Windows lacks and disables all workspaces", () => {
    const c = widgetControls({ ...defaultWidgetState(), layer: "bottom" }, windows);
    expect(c.layer.value).toBe("normal");
    expect(c.layer.disabled).toBe(false);
    expect(c.layer.options.map((o) => o.value)).toEqual(["top", "normal"]);
    expect(c.allWorkspaces).toEqual({ value: false, disabled: true });
  });
});

describe("labels", () => {
  it("formats opacity as a percentage", () => {
    expect(opacityText(0.3)).toBe("30%");
    expect(opacityText(1)).toBe("100%");
  });
  it("offers Normal everywhere", () => {
    expect(layerOptions(wayland).map((o) => o.value)).toEqual(["normal"]);
  });
  it("labels the hide button from the hidden flag", () => {
    expect(hideAllLabel(false)).toBe("Hide all widgets");
    expect(hideAllLabel(true)).toBe("Show all widgets");
  });
});
