import { Icon, type IconName } from "../components/common/Icon";
import { useWindowFrame } from "../hooks/useWindowFrame";
import { IS_MAC } from "../utils/platform";
import { fire } from "./ipcSafe";
import { PinButton } from "./PinButton";

/** Keep on top, minimize, maximize or restore, and close, for the frameless window. Mac keeps its own traffic lights. */
export function WindowControls() {
  const { maximized, fullscreen } = useWindowFrame();
  if (IS_MAC || fullscreen) return null;
  const run = (a: "minimize" | "toggleMaximize" | "close") => () =>
    fire(() => window.app.invoke("window:run", a), "Running a window action");
  const button = (label: string, icon: IconName, action: Parameters<typeof run>[0], extra = "") => (
    <button type="button" title={label} aria-label={label} className={`titlebar-winctl ${extra}`.trim()} onClick={run(action)}>
      <Icon name={icon} size={16} />
    </button>
  );
  return (
    <div className="titlebar-winctls">
      <PinButton className="titlebar-winctl" />
      {button("Minimize", "minimize", "minimize")}
      {button(maximized ? "Restore" : "Maximize", maximized ? "restore" : "maximize", "toggleMaximize")}
      {button("Close", "close", "close", "is-close")}
    </div>
  );
}
