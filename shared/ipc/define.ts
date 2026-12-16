/** Who may call or receive a channel besides the main window: `true` = main window and widgets, `"only"` = widgets only. */
export type WidgetAccess = true | "only";
export interface ChannelOptions { widget?: WidgetAccess }
export interface InvokeSpec<A extends unknown[], R> { kind: "invoke"; widget?: WidgetAccess; _t?: (...a: A) => R }
/** Renderer passes File objects; the preload turns them into paths. Never callable through invoke(). */
export interface DropSpec<R> { kind: "drop"; widget?: WidgetAccess; _t?: () => R }
/** Main -> renderer push. */
export interface EventSpec<P> { kind: "event"; widget?: WidgetAccess; _t?: (p: P) => void }

/** Keeps `widget` off the spec when it is not set, so a main-only channel is exactly `{ kind }`. */
const withOptions = <S extends { kind: string }>(spec: S, o?: ChannelOptions): S & ChannelOptions =>
  o?.widget ? { ...spec, widget: o.widget } : spec;

export const invoke = <A extends unknown[], R>(o?: ChannelOptions): InvokeSpec<A, R> => withOptions({ kind: "invoke" as const }, o);
export const drop = <R>(o?: ChannelOptions): DropSpec<R> => withOptions({ kind: "drop" as const }, o);
export const event = <P = void>(o?: ChannelOptions): EventSpec<P> => withOptions({ kind: "event" as const }, o);
