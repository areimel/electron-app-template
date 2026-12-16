import type { WidgetCapabilities, WidgetId, WidgetPatch, WidgetState, WidgetsSnapshot } from "../widgets";
import { event, invoke } from "./define";

export const widgetsIpc = {
  // main window (Settings)
  "widgets:list": invoke<[], WidgetsSnapshot>(),
  "widgets:set-open": invoke<[id: WidgetId, open: boolean], void>(),
  "widgets:update": invoke<[id: WidgetId, patch: WidgetPatch], void>(),
  "widgets:set-hidden": invoke<[hidden: boolean], void>(),
  "widgets:reset-positions": invoke<[], void>(),
  "widgets:changed": event<WidgetsSnapshot>(),
  // widget windows only: the sender identifies the widget, so none takes an id
  "widgets:self": invoke<[], { id: WidgetId; state: WidgetState; capabilities: WidgetCapabilities }>({ widget: "only" }),
  "widgets:self-changed": event<WidgetState>({ widget: "only" }),
  "widgets:show-menu": invoke<[], void>({ widget: "only" }),
  "widgets:open-main": invoke<[], void>({ widget: "only" }),
} as const;
