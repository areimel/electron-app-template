import { useCallback, useEffect, useState } from "react";
import { remainingMs, type TimerState } from "../../../shared/ipc/timer";
import { useAppEvent } from "../../hooks/useAppEvent";
import { useLatest } from "../../hooks/useLatest";

interface Options {
  /** Called with a short message when main does not answer. */
  onError: (message: string) => void;
  /** Called once with main's state when it first arrives. */
  onLoad?: (state: TimerState) => void;
}

/**
 * The timer as main holds it, for the sheet and the widget. State is fetched on every mount (leaving the
 * view does not stop the timer) and replaced by each `timer:changed` push. `now` redraws from `endsAt`:
 * the interval only asks for a repaint, it does not count.
 */
export function useTimer({ onError, onLoad }: Options) {
  const [state, setState] = useState<TimerState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const errorRef = useLatest(onError);
  const loadRef = useLatest(onLoad);

  useEffect(() => {
    let live = true;
    window.app.invoke("timer:get").then((s) => {
      if (!live) return;
      setState(s);
      loadRef.current?.(s);
    }, () => errorRef.current("Could not read the timer."));
    return () => { live = false; };
  }, [errorRef, loadRef]);

  useAppEvent("timer:changed", setState);

  const running = state?.status === "running";
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  const send = useCallback((channel: "timer:pause" | "timer:resume" | "timer:reset") => {
    window.app.invoke(channel).then(setState, () => errorRef.current("The timer did not respond."));
  }, [errorRef]);
  const start = useCallback((minutes: number, label: string) => {
    window.app.invoke("timer:start", { minutes, label }).then(setState, () => errorRef.current("The timer did not start."));
  }, [errorRef]);

  return {
    state,
    left: state ? remainingMs(state, now) : 0,
    start,
    pause: useCallback(() => send("timer:pause"), [send]),
    resume: useCallback(() => send("timer:resume"), [send]),
    reset: useCallback(() => send("timer:reset"), [send]),
  };
}
