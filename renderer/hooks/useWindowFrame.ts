import { useEffect, useState } from "react";
import type { WindowFrameState } from "../../shared/ipc/app";
import { useAppEvent } from "./useAppEvent";

const INITIAL: WindowFrameState = { maximized: false, fullscreen: false, focused: true, canKeepOnTop: false };

/** The window's maximized, fullscreen and focus state, for the custom title bar. */
export function useWindowFrame(): WindowFrameState {
  const [state, setState] = useState<WindowFrameState>(INITIAL);
  useEffect(() => {
    let alive = true;
    // A late answer must not overwrite a newer push.
    window.app.invoke("window:get-state").then((s) => { if (alive) setState((cur) => (cur === INITIAL ? s : cur)); }, () => {});
    return () => { alive = false; };
  }, []);
  useAppEvent("window:state-changed", (s) => setState(s));
  return state;
}
