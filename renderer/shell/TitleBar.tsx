import type { ModeSetting } from "../../shared/settings";
import { Icon, type IconName } from "../components/common/Icon";
import { Popover } from "../components/common/Popover";
import { ThemeControls } from "../settings/ThemeControls";
import { IconButton } from "../components/common/IconButton";
import { Kbd } from "../components/common/Kbd";
import { useWindowFrame } from "../hooks/useWindowFrame";
import { IS_MAC } from "../utils/platform";
import type { AppDefinition } from "../apps/types";
import { AppMenu } from "./AppMenu";
import type { HandlerRegistry } from "./handlerRegistry";
import { UpdateBadge } from "./UpdateBadge";
import type { UpdateState } from "../../shared/ipc/update";
import { PinButton } from "./PinButton";
import { WindowControls } from "./WindowControls";

const MODE_ICON: Record<ModeSetting, IconName> = { system: "monitor", light: "sun", dark: "moon" };

interface Props {
  name: string;
  mode: ModeSetting;
  /** Tooltip text per command id, from the command table. */
  hintOf(id: string): string;
  /** The palette command's key, from the command table. */
  paletteKey?: string;
  onPalette(): void;
  onSettings(): void;
  app: AppDefinition | null;
  registry: HandlerRegistry;
  commandsEnabled: boolean;
  menuOpen: boolean;
  onMenuOpenChange(open: boolean): void;
  update: UpdateState | null;
  onUpdate(): void;
}

/** In-page header that is the window frame: where you are, the command palette, mode and settings. */
export function TitleBar({ name, mode, hintOf, paletteKey, onPalette, onSettings, app, registry, commandsEnabled, menuOpen, onMenuOpenChange, update, onUpdate }: Props) {
  const { fullscreen, focused } = useWindowFrame();
  const controls = !IS_MAC && !fullscreen;
  return (
    <header className={`titlebar ${focused ? "" : "is-blurred"}`.trim()}>
      <span className="titlebar-name">{name}</span>
      <div className="titlebar-actions">
        <button type="button" className="titlebar-palette" onClick={onPalette} title={hintOf("shell.palette")}>
          <Icon name="search" size={18} />
          <span>Search commands</span>
          {paletteKey && <Kbd k={paletteKey} />}
        </button>
        <UpdateBadge state={update} onOpen={onUpdate} />
        <Popover icon={MODE_ICON[mode]} label="Appearance" title={hintOf("shell.cycleMode")} openOnHover panelClassName="titlebar-appearance">
          <p className="titlebar-appearance-head label">Appearance</p>
          <ThemeControls compact />
        </Popover>
        <IconButton icon="settings" label={hintOf("shell.settings")} onClick={onSettings} />
        <AppMenu app={app} registry={registry} commandsEnabled={commandsEnabled} open={menuOpen}
          onOpenChange={onMenuOpenChange} title={hintOf("shell.menu")} />
        {IS_MAC && !fullscreen && <PinButton className="icon-btn" />}
      </div>
      {controls && <span className="titlebar-divider" />}
      {controls && <WindowControls />}
    </header>
  );
}
