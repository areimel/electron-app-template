/** The pure parts of Menu: its item shape, which rows can be reached by keyboard, and which side a flyout opens on. */
export type MenuItem =
  | { kind: "item"; id: string; label: string; shortcut?: string; disabled?: boolean; onSelect(): void }
  | { kind: "submenu"; id: string; label: string; items: MenuItem[]; disabled?: boolean }
  | { kind: "separator" };

/** A row the keyboard can land on: not a separator, not disabled. */
export function isActionable(item: MenuItem): boolean {
  return item.kind !== "separator" && !item.disabled;
}

/** The next actionable index after `from` in direction `dir`, wrapping. `from` -1 starts at the matching end. -1 if none. */
export function stepIndex(items: readonly MenuItem[], from: number, dir: 1 | -1): number {
  const n = items.length;
  let i = from < 0 ? (dir === 1 ? -1 : n) : from;
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (isActionable(items[i])) return i;
  }
  return -1;
}

export function edgeIndex(items: readonly MenuItem[], edge: "first" | "last"): number {
  if (edge === "first") return items.findIndex(isActionable);
  for (let i = items.length - 1; i >= 0; i--) if (isActionable(items[i])) return i;
  return -1;
}

/** Right of the row if the flyout fits there, else left if it fits, else whichever side has more room. */
export function flyoutSide(row: { left: number; right: number }, panelWidth: number, viewportWidth: number): "left" | "right" {
  if (row.right + panelWidth <= viewportWidth) return "right";
  if (row.left - panelWidth >= 0) return "left";
  return row.left > viewportWidth - row.right ? "left" : "right";
}
