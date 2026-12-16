import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MutableRefObject } from "react";
import { useDismiss } from "../../hooks/useDismiss";
import { Icon, type IconName } from "./Icon";
import { edgeIndex, flyoutSide, isActionable, stepIndex, type MenuItem } from "./menuNav";

export type { MenuItem } from "./menuNav";

interface MenuProps {
  icon: IconName;
  /** The trigger's accessible name; also the panel's. */
  label: string;
  /** Tooltip. Default: the label. */
  title?: string;
  items: MenuItem[];
  disabled?: boolean;
  /** Controlled when `open` is given (a keyboard command can open it). */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  /** Styleguide only: start open without taking focus, with these submenu ids open too. */
  defaultOpen?: boolean;
  defaultPath?: string[];
  className?: string;
}

/** How long the pointer rests on a submenu row before it opens, and how long a sibling row waits before it closes it. */
const OPEN_MS = 150;
const CLOSE_MS = 250;

/** What every level shares. */
interface Ctx {
  path: string[];
  userOpened: MutableRefObject<boolean>;
  /** The submenu id whose first row should take focus when it mounts (a keyboard open). */
  focusInto: MutableRefObject<string | null>;
  subRows: MutableRefObject<Map<string, HTMLElement>>;
  openSub(depth: number, id: string, focus: boolean): void;
  closeLevel(depth: number): void;
  closeAll(refocus: boolean): void;
  select(item: Extract<MenuItem, { kind: "item" }>): void;
  hover(depth: number, item: MenuItem): void;
  cancelTimers(): void;
}

/** An icon button that opens a menu under it, with cascading submenus. It knows nothing about commands. */
export function Menu(p: MenuProps) {
  const [inner, setInner] = useState(p.defaultOpen ?? false);
  const controlled = p.open !== undefined;
  const open = controlled ? p.open === true : inner;
  const [path, setPath] = useState<string[]>(p.defaultPath ?? []);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const userOpened = useRef(false);
  const focusInto = useRef<string | null>(null);
  const subRows = useRef(new Map<string, HTMLElement>());
  const remembered = useRef<Element | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const cancelTimers = () => { window.clearTimeout(timer.current); timer.current = undefined; };
  useEffect(() => cancelTimers, []);

  const setOpen = (v: boolean) => { if (!controlled) setInner(v); p.onOpenChange?.(v); };
  if (open && controlled) userOpened.current = true;

  // Remember what had focus before the menu took it: that is where Edit > Paste has to land.
  useLayoutEffect(() => {
    if (!open) return;
    const a = document.activeElement;
    remembered.current = a && a !== btn.current && a !== document.body ? a : null;
  }, [open]);
  useEffect(() => { if (!open) { setPath([]); cancelTimers(); } }, [open]);
  useEffect(() => { if (p.disabled && open) setOpen(false); });

  const closeAll = (refocus: boolean) => { cancelTimers(); setOpen(false); if (refocus && userOpened.current) btn.current?.focus(); };
  const closeLevel = (depth: number) => {
    cancelTimers();
    const parent = subRows.current.get(path[depth - 1]);
    setPath(path.slice(0, depth - 1));
    parent?.focus();
  };
  // One dismiss for the whole menu: Escape closes the deepest open level first, then the menu.
  useDismiss(root, (reason) => {
    if (reason === "escape" && path.length > 0) closeLevel(path.length);
    else closeAll(reason === "escape");
  }, { enabled: open });

  const ctx: Ctx = {
    path, userOpened, focusInto, subRows, cancelTimers, closeLevel, closeAll,
    openSub(depth, id, focus) {
      cancelTimers();
      focusInto.current = focus ? id : null;
      setPath([...path.slice(0, depth), id]);
    },
    select(item) {
      cancelTimers();
      const el = remembered.current;
      setOpen(false);
      (el instanceof HTMLElement && el.isConnected ? el : btn.current)?.focus();
      queueMicrotask(() => item.onSelect());
    },
    hover(depth, item) {
      cancelTimers();
      if (item.kind === "submenu" && !item.disabled) {
        if (path[depth] === item.id) return;
        timer.current = window.setTimeout(() => ctx.openSub(depth, item.id, false), OPEN_MS);
      } else if (path.length > depth) {
        timer.current = window.setTimeout(() => setPath((cur) => cur.slice(0, depth)), CLOSE_MS);
      }
    },
  };

  const show = () => {
    if (p.disabled) return;
    userOpened.current = true;
    setOpen(true);
  };

  return (
    <div className={`menu ${p.className ?? ""}`.trim()} ref={root}>
      <button type="button" ref={btn} className={`icon-btn menu-trigger ${open ? "is-active" : ""}`.trim()}
        title={open ? undefined : p.title ?? p.label} aria-label={p.label} aria-haspopup="menu" aria-expanded={open}
        disabled={p.disabled}
        onMouseDown={(e) => e.preventDefault()} // keep focus where it was, so a command acts on it
        onClick={() => (open ? closeAll(false) : show())}
        onKeyDown={(e) => { if (!open && e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); show(); } }}>
        <Icon name={p.icon} />
      </button>
      {open && <MenuPanel items={p.items} depth={0} label={p.label} ctx={ctx} />}
    </div>
  );
}

interface PanelProps {
  items: MenuItem[];
  depth: number;
  label: string;
  ctx: Ctx;
  /** The row a flyout belongs to; the root panel has none. */
  anchor?: HTMLElement | null;
  focusFirst?: boolean;
}

function MenuPanel({ items, depth, label, ctx, anchor, focusFirst }: PanelProps) {
  const panel = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLElement | null)[]>([]);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor || !panel.current) return;
    const row = anchor.getBoundingClientRect();
    const w = panel.current.offsetWidth;
    const h = panel.current.offsetHeight;
    const side = flyoutSide(row, w, window.innerWidth);
    const top = Math.max(0, Math.min(row.top - 5, window.innerHeight - h));
    setPos({ left: side === "right" ? row.right + 3 : row.left - 3 - w, top });
  }, [anchor]);

  useEffect(() => {
    const first = edgeIndex(items, "first");
    if (focusFirst && first >= 0) rows.current[first]?.focus({ preventScroll: true });
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[role="menu"]') !== panel.current) return; // a flyout's key
    if (e.key === "Tab") { ctx.closeAll(true); return; } // the default Tab then moves on from the trigger
    const cur = rows.current.indexOf(document.activeElement as HTMLElement);
    const focus = (i: number) => rows.current[i]?.focus();
    const item = items[cur] as MenuItem | undefined;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") focus(stepIndex(items, cur, e.key === "ArrowDown" ? 1 : -1));
    else if (e.key === "Home") focus(edgeIndex(items, "first"));
    else if (e.key === "End") focus(edgeIndex(items, "last"));
    else if (e.key === "ArrowLeft" && depth > 0) ctx.closeLevel(depth);
    else if (item && isActionable(item) && item.kind === "submenu" && (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ")) ctx.openSub(depth, item.id, true);
    else if (item && isActionable(item) && item.kind === "item" && (e.key === "Enter" || e.key === " ")) ctx.select(item);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={panel} role="menu" aria-label={label} onKeyDown={onKeyDown} onPointerEnter={ctx.cancelTimers}
      className={`menu-panel ${anchor ? "is-flyout" : ""}`.trim()}
      style={anchor ? { left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? "visible" : "hidden" } : undefined}>
      {items.map((item, i) => {
        if (item.kind === "separator") return <div key={`sep-${i}`} role="separator" className="menu-sep" />;
        return <MenuRow key={item.id} item={item} depth={depth} label={label} ctx={ctx} rowRef={(el) => { rows.current[i] = el; }} />;
      })}
    </div>
  );
}

function MenuRow({ item, depth, label, ctx, rowRef }: { item: Exclude<MenuItem, { kind: "separator" }>; depth: number; label: string; ctx: Ctx; rowRef(el: HTMLElement | null): void }) {
  const el = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const sub = item.kind === "submenu";
  const isOpen = sub && ctx.path[depth] === item.id;
  useLayoutEffect(() => setAnchor(isOpen ? el.current : null), [isOpen]);

  const act = () => {
    if (item.disabled) return;
    if (item.kind === "submenu") ctx.openSub(depth, item.id, true);
    else ctx.select(item);
  };

  return (
    <div className="menu-item-wrap">
      <div ref={(node) => {
        el.current = node; rowRef(node);
        if (sub) { if (node) ctx.subRows.current.set(item.id, node); else ctx.subRows.current.delete(item.id); }
      }}
        role="menuitem" tabIndex={-1} aria-disabled={item.disabled || undefined}
        aria-haspopup={sub ? "menu" : undefined} aria-expanded={sub ? isOpen : undefined}
        className={`menu-item ${item.disabled ? "is-disabled" : ""} ${isOpen ? "is-open" : ""}`.trim()}
        onMouseDown={(e) => e.preventDefault()} onClick={act}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          ctx.hover(depth, item);
          if (ctx.userOpened.current && !item.disabled) el.current?.focus({ preventScroll: true });
        }}>
        <span className="menu-label">{item.label}</span>
        {item.kind === "item" && item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
        {sub && <span className="menu-chevron"><Icon name="chevronRight" size={14} /></span>}
      </div>
      {sub && isOpen && anchor && (
        <MenuPanel items={item.items} depth={depth + 1} label={item.label} ctx={ctx} anchor={anchor} focusFirst={ctx.focusInto.current === item.id} />
      )}
    </div>
  );
}
