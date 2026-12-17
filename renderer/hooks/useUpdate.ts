import { useCallback, useEffect, useRef, useState } from "react";
import type { UpdateState } from "../../shared/ipc/update";
import { useAppEvent } from "./useAppEvent";

export interface UpdateApi {
  /** null until main answers (or for good if it never does: the badge then stays hidden). */
  state: UpdateState | null;
  /** Asks main to check now; resolves with the new state (null if the call failed). */
  check(): Promise<UpdateState | null>;
  download(): void;
  cancel(): void;
  install(): void;
  restart(): void;
  skip(): void;
}

const warn = (what: string) => (e: unknown) => console.warn(`${what} failed:`, e);

/** The updater's state, kept current by `update:changed`, and thin callers for its channels. Only the latest answer is kept. */
export function useUpdate(): UpdateApi {
  const [state, setState] = useState<UpdateState | null>(null);
  const gen = useRef(0);
  const apply = useCallback((s: UpdateState) => { gen.current++; setState(s); }, []);

  useEffect(() => {
    const mine = gen.current;
    let alive = true;
    window.app.invoke("update:state").then((s) => { if (alive && gen.current === mine) apply(s); }, warn("update:state"));
    return () => { alive = false; };
  }, [apply]);
  useAppEvent("update:changed", apply);

  const check = useCallback(async () => {
    const mine = ++gen.current;
    try {
      const s = await window.app.invoke("update:check");
      if (gen.current === mine) apply(s);
      return s;
    } catch (e) {
      warn("update:check")(e);
      return null;
    }
  }, [apply]);
  const call = (channel: "update:download" | "update:cancel" | "update:install" | "update:restart" | "update:skip") =>
    () => { window.app.invoke(channel).catch(warn(channel)); };
  return {
    state, check,
    download: useCallback(call("update:download"), []),
    cancel: useCallback(call("update:cancel"), []),
    install: useCallback(call("update:install"), []),
    restart: useCallback(call("update:restart"), []),
    skip: useCallback(call("update:skip"), []),
  };
}
