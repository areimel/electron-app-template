import { useEffect, useState } from "react";
import type { LaunchInfo } from "../../shared/ipc/app";
import { Field } from "../components/common/Field";
import { Switch } from "../components/common/Switch";
import { useShell } from "../shell/ShellContext";
import { x11Hint } from "./x11Model";

/** Linux only: run under X11 (through XWayland) so keep on top works. Stored in launch-options.json, read at start. */
export function X11Field() {
  const { toast } = useShell();
  const [info, setInfo] = useState<LaunchInfo | null>(null);
  useEffect(() => {
    let alive = true;
    window.app.invoke("app:get-launch-options").then((i) => { if (alive) setInfo(i); }, () => {});
    return () => { alive = false; };
  }, []);
  if (window.app.platform !== "linux" || !info) return null;
  const change = (linuxX11: boolean) => {
    const before = info;
    setInfo({ ...info, linuxX11 });
    window.app.invoke("app:set-launch-options", { linuxX11 }).catch(() => {
      setInfo(before);
      toast("error", "Could not save the X11 setting. Check that the data folder can be written to and try again.");
    });
  };
  return (
    <Field label="Use X11 (needed for keep on top)" hint={x11Hint(info)}>
      <Switch label="Use X11 (needed for keep on top)" checked={info.linuxX11} onChange={change} />
    </Field>
  );
}
