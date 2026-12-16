/** Pure: no electron. `x`/`y` are absent when the position is unknown or no longer on a display. */
export interface Rect { x: number; y: number; width: number; height: number }
export interface Bounds { x?: number; y?: number; width: number; height: number }
export interface WindowState { bounds: Bounds | null; maximized: boolean }

export const MIN_WIDTH = 720;
export const MIN_HEIGHT = 480;
const MAX_SIZE = 20_000;
const VISIBLE_W = 100;   // how much of the window must overlap a work area to count as visible
const VISIBLE_H = 50;

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

export function healWindowState(raw: unknown): WindowState {
  if (!isObj(raw)) return { bounds: null, maximized: false };
  const maximized = raw.maximized === true;
  const b = raw.bounds;
  if (!isObj(b) || !num(b.width) || !num(b.height) || b.width < 1 || b.height < 1 || b.width > MAX_SIZE || b.height > MAX_SIZE) {
    return { bounds: null, maximized };
  }
  const bounds: Bounds = { width: Math.round(b.width), height: Math.round(b.height) };
  if (num(b.x) && num(b.y) && Math.abs(b.x) <= 100_000 && Math.abs(b.y) <= 100_000) {
    bounds.x = Math.round(b.x);
    bounds.y = Math.round(b.y);
  }
  return { bounds, maximized };
}

const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** The work area the window sufficiently overlaps (VISIBLE_W x VISIBLE_H, or less for a small window). */
function visibleArea(x: number, y: number, width: number, height: number, workAreas: Rect[]): Rect | undefined {
  return workAreas.find((w) =>
    overlap(x, x + width, w.x, w.x + w.width) >= Math.min(VISIBLE_W, width) &&
    overlap(y, y + height, w.y, w.y + w.height) >= Math.min(VISIBLE_H, height));
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(v, hi));

/** Keeps the window on a visible work area; drops x/y when off every display; the minimum size defaults to 720x480. */
export function fitToDisplays(
  s: WindowState,
  workAreas: Rect[],
  min: { width: number; height: number } = { width: MIN_WIDTH, height: MIN_HEIGHT },
): WindowState {
  if (!s.bounds) return s;
  const { x, y } = s.bounds;
  let width = Math.max(min.width, s.bounds.width);
  let height = Math.max(min.height, s.bounds.height);
  if (workAreas.length === 0) return { ...s, bounds: { x, y, width, height } };

  const area = x === undefined || y === undefined ? undefined : visibleArea(x, y, width, height, workAreas);
  const target = area ?? workAreas[0];
  width = Math.max(min.width, Math.min(width, target.width));
  height = Math.max(min.height, Math.min(height, target.height));
  if (!area || x === undefined || y === undefined) return { ...s, bounds: { width, height } };
  return {
    ...s,
    bounds: {
      x: clamp(x, area.x, area.x + area.width - width),
      y: clamp(y, area.y, area.y + area.height - height),
      width, height,
    },
  };
}

/** For a small fixed-size window: the position pulled fully inside the work area it is visible on, or null when it is on none. */
export function fitPosition(
  p: { x: number; y: number },
  size: { width: number; height: number },
  workAreas: Rect[],
): { x: number; y: number } | null {
  const area = visibleArea(p.x, p.y, size.width, size.height, workAreas);
  if (!area) return null;
  return {
    x: Math.max(area.x, Math.min(p.x, area.x + area.width - size.width)),
    y: Math.max(area.y, Math.min(p.y, area.y + area.height - size.height)),
  };
}
