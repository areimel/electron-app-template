import { useCallback, useEffect, useState } from "react";
import type { WidgetId, WidgetPatch, WidgetsSnapshot } from "../../shared/widgets";
import { useAppEvent } from "./useAppEvent";

export interface WidgetsApi {
  /** null until the first answer. */
  snapshot: WidgetsSnapshot | null;
  setOpen(id: WidgetId, open: boolean): Promise<void>;
  update(id: WidgetId, patch: WidgetPatch): Promise<void>;
  setHidden(hidden: boolean): Promise<void>;
  resetPositions(): Promise<void>;
}

/** The widgets snapshot, kept current by `widgets:changed`, and thin setters for the channels. */
export function useWidgets(): WidgetsApi {
  const [snapshot, setSnapshot] = useState<WidgetsSnapshot | null>(null);
  useEffect(() => {
    let alive = true;
    // A late answer must not overwrite a newer push.
    window.app.invoke("widgets:list").then((s) => { if (alive) setSnapshot((cur) => cur ?? s); }, () => {});
    return () => { alive = false; };
  }, []);
  useAppEvent("widgets:changed", (s) => setSnapshot(s));
  return {
    snapshot,
    setOpen: useCallback((id, open) => window.app.invoke("widgets:set-open", id, open), []),
    update: useCallback((id, patch) => window.app.invoke("widgets:update", id, patch), []),
    setHidden: useCallback((hidden) => window.app.invoke("widgets:set-hidden", hidden), []),
    resetPositions: useCallback(() => window.app.invoke("widgets:reset-positions"), []),
  };
}
