import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ResultOf } from "../../shared/ipc";
import type { WidgetState } from "../../shared/widgets";
import { useAppEvent } from "../hooks/useAppEvent";

export type WidgetSelf = ResultOf<"widgets:self">;

/** This widget's own id, saved state and what the platform allows; null until main answers. Live: follows `widgets:self-changed`. */
export function useWidgetSelf(): WidgetSelf | null {
  const [self, setSelf] = useState<WidgetSelf | null>(null);
  // A push that arrives before the first answer is newer than that answer, so it is kept and wins.
  const pushed = useRef<WidgetState | null>(null);
  useEffect(() => {
    let alive = true;   // only the latest request may set state
    window.app.invoke("widgets:self").then(
      (s) => { if (alive) setSelf(pushed.current ? { ...s, state: pushed.current } : s); },
      (e: unknown) => console.error("Could not read the widget state:", e),
    );
    return () => { alive = false; };
  }, []);
  useAppEvent("widgets:self-changed", (state) => {
    pushed.current = state;
    setSelf((cur) => (cur ? { ...cur, state } : cur));
  });
  return self;
}

/** The host provides it once; WidgetFrame and widget bodies read it. */
export const WidgetSelfContext = createContext<WidgetSelf | null>(null);
export const useWidgetContext = (): WidgetSelf | null => useContext(WidgetSelfContext);
