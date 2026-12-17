import { appIpc } from "./app"; import { dataIpc } from "./data"; import { settingsIpc } from "./settings";
import { editorIpc } from "./editor"; import { clipboardIpc } from "./clipboard"; import { timerIpc } from "./timer";
import { systemIpc } from "./system"; import { newsIpc } from "./news"; import { playerIpc } from "./player";
import { widgetsIpc } from "./widgets"; import { updateIpc } from "./update";
import type { InvokeSpec, DropSpec, EventSpec } from "./define";

export const IPC_PARTS = { app: appIpc, data: dataIpc, settings: settingsIpc, editor: editorIpc, clipboard: clipboardIpc,
  timer: timerIpc, system: systemIpc, news: newsIpc, player: playerIpc, widgets: widgetsIpc, update: updateIpc } as const;
export const IPC = { ...appIpc, ...dataIpc, ...settingsIpc, ...editorIpc, ...clipboardIpc, ...timerIpc,
  ...systemIpc, ...newsIpc, ...playerIpc, ...widgetsIpc, ...updateIpc } as const;
type Ipc = typeof IPC;
type ChannelsOf<K> = { [C in keyof Ipc]: Ipc[C] extends K ? C : never }[keyof Ipc];
export type InvokeChannel = ChannelsOf<InvokeSpec<any, any>>;
export type DropChannel = ChannelsOf<DropSpec<any>>;
export type EventChannel = ChannelsOf<EventSpec<any>>;
export type ArgsOf<C extends InvokeChannel> = Ipc[C] extends InvokeSpec<infer A, any> ? A : never;
export type ResultOf<C extends InvokeChannel | DropChannel> =
  Ipc[C] extends InvokeSpec<any, infer R> ? R : Ipc[C] extends DropSpec<infer R> ? R : never;
export type PayloadOf<E extends EventChannel> = Ipc[E] extends EventSpec<infer P> ? P : never;
export type ChannelKind = Ipc[keyof Ipc]["kind"];

/** Who may use a channel: the main window only, both, or widgets only (the `widget` flag on its spec). */
export type Audience = "main" | "both" | "widget";
export type { Caller } from "../widgets";
export function channelAudience(channel: string): Audience {
  const flag = (IPC as Record<string, { widget?: true | "only" }>)[channel]?.widget;
  return flag === "only" ? "widget" : flag === true ? "both" : "main";
}
/** True when the channel exists and `callerKind` is in its audience. */
export function mayUse(callerKind: "main" | "widget", channel: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(IPC, channel)) return false;
  const a = channelAudience(channel);
  return a === "both" || a === callerKind;
}
/** True for channels a widget window may use (flag `true` or `"only"`). */
export const isWidgetChannel = (channel: string): boolean => mayUse("widget", channel);
