import { Icon } from "../components/common/Icon";
import { useSetting } from "../hooks/useSettings";
import { useWindowFrame } from "../hooks/useWindowFrame";
import { SHELL_COMMANDS } from "../../shared/commands";
import { IS_MAC } from "../utils/platform";
import { hintFor } from "./commandTable";

export const PIN_UNAVAILABLE = "Keep on top isn't available on Wayland. Turn on X11 in Settings, or press Alt+Space and choose Always on top.";

/**
 * Toggles the keepOnTop setting; main applies it to the window. On Wayland the app cannot keep itself on
 * top, so the button stays visible but inert (aria-disabled, so its tooltip still shows) and says why.
 */
export function PinButton({ className }: { className: string }) {
  const [keepOnTop, setKeepOnTop] = useSetting("keepOnTop");
  const { canKeepOnTop } = useWindowFrame();
  const on = canKeepOnTop && keepOnTop;
  return (
    <button type="button" className={className} aria-label="Keep on top" aria-pressed={on} aria-disabled={!canKeepOnTop}
      title={canKeepOnTop ? hintFor(SHELL_COMMANDS, "shell.keepOnTop", IS_MAC) : PIN_UNAVAILABLE}
      onClick={() => { if (canKeepOnTop) setKeepOnTop(!keepOnTop); }}>
      <Icon name="pin" size={16} />
    </button>
  );
}
