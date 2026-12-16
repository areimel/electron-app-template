import { useEffect, useMemo, useState } from "react";
import { buildMenuModel } from "../../shared/menuModel";
import { APPS } from "../apps/registry";
import type { AppDefinition } from "../apps/types";
import { Menu } from "../components/common/Menu";
import { IS_MAC } from "../utils/platform";
import { menuContext } from "./commandTable";
import type { HandlerRegistry } from "./handlerRegistry";
import { fire } from "./ipcSafe";
import { toMenuItems } from "./appMenuModel";

interface Props {
  app: AppDefinition | null;
  registry: HandlerRegistry;
  /** False while a dialog or the palette owns the keyboard: the trigger is disabled. */
  commandsEnabled: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
}

/** The in-app twin of the native menu: the same model, drawn by the common Menu. */
export function AppMenu({ app, registry, commandsEnabled, open, onOpenChange, title }: Props) {
  const [dev, setDev] = useState(false);
  useEffect(() => {
    let alive = true;
    window.app.invoke("app:info").then((i) => { if (alive) setDev(!i.isPackaged); }, () => {});
    return () => { alive = false; };
  }, []);

  // Rebuilt on every open: the handlers (and so the disabled rows) change as apps mount.
  const items = useMemo(() => {
    const groups = buildMenuModel({ mac: IS_MAC, dev, context: menuContext(app, APPS) });
    return toMenuItems(groups, {
      mac: IS_MAC,
      hasHandler: (id) => registry.has(id),
      run: (id) => registry.run(id),
      runAction: (a) => fire(() => window.app.invoke("window:run", a), "Running a window action"),
      openLink: (k) => fire(() => window.app.invoke("links:open", k), "Opening a link"),
    });
  }, [app, dev, registry, open]);

  return <Menu icon="more" label="Menu" title={title} items={items} disabled={!commandsEnabled} open={open} onOpenChange={onOpenChange} />;
}
