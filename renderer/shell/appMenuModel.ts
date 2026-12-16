// Pure: the shared menu model as the items the common Menu draws.
import type { LinkKey } from "../../shared/brand";
import { formatKey, keysOf } from "../../shared/commands";
import type { MenuAction, MenuEntry, MenuGroup } from "../../shared/menuModel";
import type { MenuItem } from "../components/common/menuNav";

export interface AppMenuDeps {
  mac: boolean;
  hasHandler(id: string): boolean;
  run(id: string): void;
  runAction(a: MenuAction): void;
  openLink(k: LinkKey): void;
}

function toItem(e: Exclude<MenuEntry, { kind: "separator" }>, d: AppMenuDeps): MenuItem {
  if (e.kind === "command") {
    const key = e.accel ? keysOf(e.command)[0] : undefined;
    return {
      kind: "item", id: e.command.id, label: e.command.label, disabled: !d.hasHandler(e.command.id),
      ...(key ? { shortcut: formatKey(key, d.mac) } : {}), onSelect: () => d.run(e.command.id),
    };
  }
  if (e.kind === "action") {
    return {
      kind: "item", id: `action:${e.action}`, label: e.label,
      ...(e.accel ? { shortcut: formatKey(e.accel.accelerator, d.mac) } : {}), onSelect: () => d.runAction(e.action),
    };
  }
  return { kind: "item", id: `link:${e.key}`, label: e.label, onSelect: () => d.openLink(e.key) };
}

/** One submenu per non-empty group; no leading, trailing or doubled separators. */
export function toMenuItems(groups: readonly MenuGroup[], d: AppMenuDeps): MenuItem[] {
  const out: MenuItem[] = [];
  for (const g of groups) {
    const items: MenuItem[] = [];
    for (const e of g.entries) {
      if (e.kind === "separator") {
        if (items.length && items[items.length - 1].kind !== "separator") items.push({ kind: "separator" });
      } else items.push(toItem(e, d));
    }
    while (items.length && items[items.length - 1].kind === "separator") items.pop();
    if (items.length) out.push({ kind: "submenu", id: g.id, label: g.label, items });
  }
  return out;
}
