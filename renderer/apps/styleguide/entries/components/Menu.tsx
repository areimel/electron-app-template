import type { ReactNode } from "react";
import { Menu, type MenuItem } from "../../../../components/common/Menu";
import type { CatalogueEntry } from "../../types";

const noop = () => {};
const ITEMS: MenuItem[] = [
  { kind: "item", id: "new", label: "New note", shortcut: "Ctrl+N", onSelect: noop },
  { kind: "item", id: "find", label: "Find", shortcut: "Ctrl+F", onSelect: noop },
  { kind: "separator" },
  { kind: "submenu", id: "edit", label: "Edit", items: [
    { kind: "item", id: "cut", label: "Cut", shortcut: "Ctrl+X", onSelect: noop },
    { kind: "item", id: "copy", label: "Copy", shortcut: "Ctrl+C", onSelect: noop },
    { kind: "item", id: "paste", label: "Paste", shortcut: "Ctrl+V", onSelect: noop },
  ] },
  { kind: "item", id: "export", label: "Export", disabled: true, onSelect: noop },
];

const wrap = (node: ReactNode) => <div style={{ display: "flex", justifyContent: "flex-end", minWidth: 420 }}>{node}</div>;

export const entry = {
  id: "menu",
  title: "Menu",
  family: "overlays",
  source: "renderer/components/common/Menu.tsx",
  exports: ["Menu", "MenuItem"],
  purpose: "An icon button that opens a list of actions, with submenus that cascade to the side. It knows nothing about commands: the caller maps its own actions to rows. Use it for a command menu such as the title bar's.",
  useFor: [
    "The overflow menu in the title bar, with the app's commands grouped in submenus.",
    "A short list of actions, some with a keyboard shortcut shown on the right.",
  ],
  notFor: [
    "Choosing one value from a list: use Dropdown.",
    "A few settings that take effect at once: use Popover.",
    "Anything that needs a form or a decision: use FormDialog or a confirm dialog.",
  ],
  snippet: "<Menu icon=\"more\" label=\"Menu\" items={[\n  { kind: \"item\", id: \"new\", label: \"New note\", shortcut: \"Ctrl+N\", onSelect: newNote },\n  { kind: \"separator\" },\n  { kind: \"submenu\", id: \"edit\", label: \"Edit\", items: [...] },\n]} />",
  specimens: [
    { label: "Closed", render: () => <Menu icon="more" label="Menu" items={ITEMS} /> },
    { label: "Open", minHeight: 230, render: () => wrap(<Menu icon="more" label="Menu" items={ITEMS} defaultOpen />) },
    {
      label: "Open with a submenu", minHeight: 230, wide: true,
      render: () => wrap(<Menu icon="more" label="Menu" items={ITEMS} defaultOpen defaultPath={["edit"]} />),
    },
  ],
  notes: [
    "Arrow keys move and skip separators and disabled rows; Home and End jump to the ends. Right arrow, Enter or Space open a submenu, left arrow closes it, Escape closes one level at a time, Tab closes the menu.",
    "A row runs after the menu has closed and focus is back where it was, so a command such as Paste acts on the field that was focused. defaultOpen and defaultPath exist for this page only.",
    "A submenu opens after a short rest of the pointer and stays open while the pointer crosses to it. It opens to the side with room, and a long list scrolls inside the window.",
  ],
} satisfies CatalogueEntry;
