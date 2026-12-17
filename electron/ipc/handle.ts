import { ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { isAbsolute } from "node:path";
import { stat } from "node:fs/promises";
import {
  IPC, channelAudience, type ArgsOf, type Caller, type DropChannel, type EventChannel, type InvokeChannel, type PayloadOf, type ResultOf,
} from "../../shared/ipc";
import { isSuperseded } from "../../shared/superseded";
import type { WidgetId } from "../../shared/widgets";
import { log } from "../features/logger";
import { refusal, widgetReceives } from "../features/widgetsModel";
import { getWindow } from "../window";
import { IpcArgError } from "./validate";

export type Check<T> = (x: unknown, at: string) => T;            // throws IpcArgError

/** What every handler gets as its last argument: who called, and the calling web contents. */
export interface CallContext { caller: Caller; sender: WebContents }

/** How handle.ts finds widget windows without importing the widget feature (that would be a cycle). */
export interface WidgetLookup {
  idOf(contents: WebContents): WidgetId | null;
  all(): { id: WidgetId; contents: WebContents }[];
}

const MAX_DROPPED = 32;
let widgets: WidgetLookup = { idOf: () => null, all: () => [] };

/** Called once by features/widgets.ts. */
export function setWidgetLookup(lookup: WidgetLookup): void {
  widgets = lookup;
}

function assertKind(channel: string, kind: "invoke" | "drop" | "event"): void {
  const spec = (IPC as Record<string, { kind: string } | undefined>)[channel];
  if (!spec || spec.kind !== kind) throw new Error(`Not a ${kind} channel: ${channel}`);
}

/** The main window's top frame, or a registered widget window's top frame; anything else (a subframe, another page) is refused. */
export function callerOf(e: IpcMainInvokeEvent, channel: string): Caller {
  const win = getWindow();
  if (win && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame) return { kind: "main" };
  const id = widgets.idOf(e.sender);
  if (id && e.senderFrame === e.sender.mainFrame) return { kind: "widget", id };
  throw new Error(`Refused ${channel}: untrusted sender`);
}

/** callerOf, then the channel's audience: widgets only on flagged channels, the main window not on widget-only ones. */
function admit(e: IpcMainInvokeEvent, channel: string): Caller {
  const caller = callerOf(e, channel);
  const why = refusal(caller.kind, channel);
  if (why) throw new Error(why);
  return caller;
}

/** Errors cross IPC as plain Error(message); a superseded request is expected and not logged. */
function plain(channel: string, e: unknown): Error {
  const message = e instanceof Error ? e.message : String(e);
  if (!isSuperseded(e)) log[e instanceof IpcArgError ? "warn" : "error"]("ipc", `${channel}: ${message}`);
  return new Error(message);
}

/**
 * Checks the channel kind, admits the caller (main window, or a widget on a flagged channel), validates, logs and
 * re-throws as Error(message). `fn` gets the checked arguments and then a CallContext, which most handlers ignore.
 */
export function handle<C extends InvokeChannel>(
  channel: C, validate: (args: unknown[]) => ArgsOf<C>,
  fn: (...args: [...ArgsOf<C>, CallContext]) => ResultOf<C> | Promise<ResultOf<C>>): void {
  assertKind(channel, "invoke");
  ipcMain.handle(channel, async (e, ...args: unknown[]) => {
    try {
      const caller = admit(e, channel);
      return await fn(...validate(args), { caller, sender: e.sender });
    } catch (err) {
      throw plain(channel, err);
    }
  });
}

/** Main window only. Paths arrive already resolved by the preload; handleDrop re-checks: string[] <= 32, absolute, existing regular files. */
export function handleDrop<C extends DropChannel>(channel: C, fn: (paths: string[]) => Promise<ResultOf<C>>): void {
  assertKind(channel, "drop");
  ipcMain.handle(channel, async (e, paths: unknown) => {
    try {
      if (callerOf(e, channel).kind !== "main") throw new Error(`Refused ${channel}: not available to widgets`);
      if (!Array.isArray(paths) || paths.length > MAX_DROPPED) throw new IpcArgError("#1", `a list of at most ${MAX_DROPPED} paths`);
      const checked: string[] = [];
      for (const p of paths as unknown[]) {
        if (typeof p !== "string" || !isAbsolute(p)) throw new IpcArgError("#1", "absolute path strings");
        if ((await stat(p).catch(() => null))?.isFile()) checked.push(p);   // vanished or not a regular file: skipped
      }
      return await fn(checked);
    } catch (err) {
      throw plain(channel, err);
    }
  });
}

type Payload<E extends EventChannel> = PayloadOf<E> extends void ? [] : [PayloadOf<E>];

function send(contents: WebContents, event: string, payload: unknown[]): void {
  if (!contents.isDestroyed()) contents.send(event, ...payload);
}

/**
 * Pushes an event to the main window and, by the channel's audience, to widget windows. A widget-only event never
 * goes to the main window; `data:changed` goes only to widgets that list the collection (widgetReceives).
 */
export function emit<E extends EventChannel>(event: E, ...payload: Payload<E>): void {
  assertKind(event, "event");
  const audience = channelAudience(event);
  const win = getWindow();
  if (audience !== "widget" && win) send(win.webContents, event, payload);
  if (audience === "main") return;
  for (const w of widgets.all()) if (widgetReceives(event, w.id, payload[0])) send(w.contents, event, payload);
}

/** Pushes an event to one web contents (a widget's own state, a sample for one subscriber), if it may receive it. */
export function emitTo<E extends EventChannel>(contents: WebContents, event: E, ...payload: Payload<E>): void {
  assertKind(event, "event");
  const win = getWindow();
  const isMain = win !== null && contents === win.webContents;
  const id = isMain ? null : widgets.idOf(contents);
  if (isMain ? refusal("main", event) === null : id !== null && widgetReceives(event, id, payload[0])) send(contents, event, payload);
}
