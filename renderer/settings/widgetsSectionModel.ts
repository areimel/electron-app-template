import { MIN_OPACITY, WIDGET_LAYERS, effectiveState, type WidgetCapabilities, type WidgetLayer, type WidgetState } from "../../shared/widgets";

const LAYER_LABELS: Record<WidgetLayer, string> = { top: "Above", normal: "Normal", bottom: "Below" };

export interface WidgetControls {
  layer: { value: WidgetLayer; disabled: boolean; options: { value: WidgetLayer; label: string }[] };
  locked: { value: boolean; disabled: boolean };
  opacity: { value: number; disabled: boolean; text: string };
  allWorkspaces: { value: boolean; disabled: boolean };
}

/** "70%" for an opacity of 0.7. */
export function opacityText(v: number): string {
  return `${Math.round(v * 100)}%`;
}

/** Layers this system offers: "Normal" always, "Above" and "Below" where the capabilities allow. */
export function layerOptions(c: WidgetCapabilities): { value: WidgetLayer; label: string }[] {
  const ok: Record<WidgetLayer, boolean> = { top: c.layerTop, normal: true, bottom: c.layerBottom };
  return WIDGET_LAYERS.filter((l) => ok[l]).map((value) => ({ value, label: LAYER_LABELS[value] }));
}

/** What each control shows and whether it can be changed, from the stored state and what the system allows. */
export function widgetControls(state: WidgetState, c: WidgetCapabilities): WidgetControls {
  const eff = effectiveState(state, c);
  const opacity = Math.max(MIN_OPACITY, eff.opacity);
  return {
    layer: { value: eff.layer, disabled: !c.layerTop && !c.layerBottom, options: layerOptions(c) },
    // Lock works everywhere: a locked plate is not a drag region, whatever the display server allows.
    locked: { value: state.locked, disabled: false },
    opacity: { value: opacity, disabled: !c.opacity, text: opacityText(opacity) },
    // A bottom widget is always on all workspaces, so the switch shows on and cannot change.
    allWorkspaces: { value: eff.allWorkspaces, disabled: !c.allWorkspaces || eff.layer === "bottom" },
  };
}

export function hideAllLabel(hidden: boolean): string {
  return hidden ? "Show all widgets" : "Hide all widgets";
}
