import { WIDGET_IDS, WIDGET_LAYERS, healWidgetPatch, type WidgetId, type WidgetPatch } from "../../shared/widgets";
import {
  closeWidget, openMainFor, openWidget, resetWidgetPositions, setWidgetsHidden, showWidgetMenu, updateWidget, widgetSelf,
  widgetsSnapshot,
} from "../features/widgets";
import { handle, type CallContext, type Check } from "./handle";
import { v } from "./validate";

const widgetId = v.oneOf(WIDGET_IDS);

/** Each field optional but checked when present; unknown keys dropped; opacity clamped by healWidgetPatch. */
const patchShape = v.object({
  layer: v.optional(v.oneOf(WIDGET_LAYERS)),
  locked: v.optional(v.bool),
  opacity: v.optional(v.number),
  allWorkspaces: v.optional(v.bool),
});
const widgetPatch: Check<WidgetPatch> = (x, at) => healWidgetPatch(patchShape(x, at));

/** The widget-side channels take no id: the sender is the widget (handle() admits only widgets on them). */
function self(ctx: CallContext): WidgetId {
  if (ctx.caller.kind !== "widget") throw new Error("Refused: only for widget windows");
  return ctx.caller.id;
}

export function register(): void {
  // main window (Settings)
  handle("widgets:list", v.none, () => widgetsSnapshot());
  handle("widgets:set-open", v.args(widgetId, v.bool), (id, open) => (open ? openWidget(id) : closeWidget(id)));
  handle("widgets:update", v.args(widgetId, widgetPatch), (id, patch) => updateWidget(id, patch));
  handle("widgets:set-hidden", v.args(v.bool), (hidden) => setWidgetsHidden(hidden));
  handle("widgets:reset-positions", v.none, () => resetWidgetPositions());
  // widget windows
  handle("widgets:self", v.none, (ctx) => widgetSelf(self(ctx)));
  handle("widgets:show-menu", v.none, (ctx) => showWidgetMenu(self(ctx), ctx.sender));
  handle("widgets:open-main", v.none, (ctx) => openMainFor(self(ctx)));
}
