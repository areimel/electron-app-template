# Desktop widgets

## Context

The template gets a ninth desktop skill: small floating windows ("widgets") that live outside the main window, in the manner of macOS desktop widgets or Rainmeter. The user turns a widget on, drags it where they want it, and it keeps its place across restarts. Each widget can sit above other windows, below them, or behave like a normal window. This is the app's first multi-window feature, so the work is reusable plumbing first and five demo widgets second.

Decided with the owner in brainstorming (2026-12-16):

- **Purpose:** reusable widget plumbing for apps cloned from the template, plus demo widgets that teach it.
- **Architecture:** one small frameless window per widget, loading its own light page (no app shell).
- **Instances:** one per kind. A widget is on or off.
- **First widgets:** Clock, Timer, System meters, Tasks, News headlines.
- **Lifecycle:** widgets keep running when the main window is closed.
- **Linux:** measure first (the spike below), then follow the keep-on-top precedent: layering is offered only off Wayland, and the existing "Use X11" switch is the way in.

Goals: a widget is declared in one place and gets a window, saved state, a Settings row and a context menu without further wiring; widgets read the same main-side state as their demos; a widget window can call only what it needs.
Non-goals (later): Activity tracker, Pinned note and Snippets widgets, several instances of one widget, per-widget size, click-through, snap to grid, start at login, always-on-bottom on Windows, general multiple main windows.
Anti-goals: a widget that can reach dialogs, launch options or window actions; a widget stranded off-screen with no way back; an option that looks available on Wayland and silently does nothing; an app that cannot be quit once the main window is closed.

## Approaches

1. **Window per widget, light page (chosen).** Independent layer and position per widget, a short IPC allowlist, and each demo owns its widget. Cost: one renderer process per open widget, roughly 60 to 100 MB.
2. **Window per widget, full app page with a widget route.** Less build setup, but every widget loads the shell and inherits all of the main window's IPC access.
3. **One transparent full-screen overlay.** One extra process, but one layer for every widget, and click-through around them does not work on Linux.

## Spike results (2026-12-16, Ubuntu GNOME, Wayland session, Electron 45)

A throwaway frameless window, run natively on Wayland and again with `--ozone-platform=x11` (XWayland). X11 values were read back with `xprop`.

| Capability | Wayland | X11 (XWayland) |
| --- | --- | --- |
| Position at creation and `setPosition` | no: the window reports 0,0, then echoes what was asked | yes: 200,200 at creation, 640,420 after the move |
| `setAlwaysOnTop(true)` | `isAlwaysOnTop()` says true, nothing happens (known) | yes: `_NET_WM_STATE_ABOVE` |
| `type: "desktop"` (bottom) | not usable | yes: `_NET_WM_WINDOW_TYPE_DESKTOP`, first in `_NET_CLIENT_LIST_STACKING` although created last; the compositor also makes it sticky (all workspaces) |
| `setVisibleOnAllWorkspaces(true)` | no (stays false) | yes: `_NET_WM_DESKTOP = 0xFFFFFFFF` |
| `setOpacity(0.5)` | reports 0.5, unverified | sets `_NET_WM_WINDOW_OPACITY` |

Not measured (no input injection, no screenshot of the real desktop): whether a right-click reaches the page on a drag region, whether a desktop-type window takes clicks, how opacity looks. These are owner checks.

Consequences: on Wayland a widget still opens and can be dragged by hand, but position restore, layer, all workspaces and opacity are shown disabled with the reason. Opacity uses `win.setOpacity` on an opaque window (no `transparent: true`), one mechanism for every platform. A bottom widget is always on all workspaces.

## Design

### 1. Contracts (`shared/`)

`shared/widgets.ts` (pure, tested):

```ts
export const WIDGET_IDS = ["clock", "timer", "system", "tasks", "news"] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];
export interface WidgetSpec { id: WidgetId; name: string; width: number; height: number;
  appId: string | null;                       // the demo "Open app" goes to; null for Clock
  collections: readonly CollectionName[] }    // collections this widget may read and update
export const WIDGETS: Record<WidgetId, WidgetSpec>;
export type WidgetLayer = "top" | "normal" | "bottom";
export interface WidgetState { open: boolean; x: number | null; y: number | null;
  layer: WidgetLayer; locked: boolean; opacity: number; allWorkspaces: boolean }   // opacity 0.3..1
export type WidgetPatch = Partial<Pick<WidgetState, "layer" | "locked" | "opacity" | "allWorkspaces">>;
export interface WidgetsFile { version: 1; hidden: boolean; items: Record<WidgetId, WidgetState> }
export interface WidgetCapabilities { layerTop: boolean; layerBottom: boolean; position: boolean;
  opacity: boolean; allWorkspaces: boolean; reason: string | null }   // reason: one sentence when anything is false
export interface WidgetsSnapshot { hidden: boolean; items: Record<WidgetId, WidgetState>; capabilities: WidgetCapabilities }
export function defaultWidgetState(): WidgetState;        // closed, no position, normal, unlocked, opacity 1
export function healWidgetsFile(raw: unknown): WidgetsFile;   // unknown ids dropped, missing ids defaulted, newer version = defaults
export function healWidgetPatch(raw: unknown): WidgetPatch;   // keeps valid keys, clamps opacity
export function widgetCapabilities(displayServer: DisplayServer, platform: string): WidgetCapabilities;
export function effectiveState(s: WidgetState, c: WidgetCapabilities): WidgetState;   // what main applies: unavailable options fall back to normal/1/false; bottom forces allWorkspaces
export function isWidgetId(x: unknown): x is WidgetId;
```

Capabilities: Wayland, everything false with the reason "Wayland does not let an app place or layer its own windows. Turn on X11 in Settings."; X11 and macOS, everything true; Windows, everything but `layerBottom` and `allWorkspaces` (`setVisibleOnAllWorkspaces` does nothing there). Default sizes are the builder's call per widget (about 220 to 320 px wide).

`shared/ipc/define.ts`: `invoke`, `drop` and `event` take an optional `{ widget: true | "only" }`, kept on the spec as `widget?: true | "only"`. Without it a channel is main-window only; `true` means the main window and widgets; `"only"` means widgets only (the three widget-side channels and `widgets:self-changed`). `shared/ipc/index.ts` exports `isWidgetChannel(name)`.

`shared/ipc/widgets.ts`, a new part in `IPC_PARTS`:

| Channel | Caller | Meaning |
| --- | --- | --- |
| `widgets:list` → `WidgetsSnapshot` | main | everything Settings needs |
| `widgets:set-open [id, boolean]` | main | open or close one |
| `widgets:update [id, WidgetPatch]` | main | change options |
| `widgets:set-hidden [boolean]` | main | hide or show all (kept in the file) |
| `widgets:reset-positions` | main | forget every saved position and re-centre open widgets |
| `widgets:changed` event `WidgetsSnapshot` | to main | after any change, including a drag |
| `widgets:self` → `{ id, state, capabilities }` | widget | the caller's own state |
| `widgets:self-changed` event `WidgetState` | to that widget | its state changed |
| `widgets:show-menu` | widget | native context menu for the caller; no arguments |
| `widgets:open-main` | widget | show the main window on the widget's app (home for Clock) |

Existing channels that get the widget flag: `settings:get`, `settings:changed`, all `timer:*`, `system:subscribe`, `system:unsubscribe`, `system:sample`, `data:list`, `data:update`, `data:changed`, `system:info` (`useSystem` needs it; it identifies nobody), `news:list`, `news:open`, the new `news:changed`, and `log:write`. Nothing else.

`shared/ipc/bridge.ts`: `window.app.widget: WidgetId | null`. Main passes `--app-widget=<id>` in `additionalArguments`; the preload reads it as it reads `--app-theme`.

### 2. Main process

**Callers and events (`electron/ipc/handle.ts`).** `assertSender` becomes `callerOf(e)`, returning `{ kind: "main" }` for the main window's top frame, `{ kind: "widget", id }` for a registered widget window's top frame, and throwing otherwise. A widget caller on a channel without the flag is refused (`Refused <channel>: not available to widgets`); a main caller on the three widget-only channels is refused too. `handle`'s `fn` receives the caller as an extra last argument, which existing handlers ignore. `handle.ts` must not import the widget feature (it would be a cycle): it exposes `setWidgetLookup({ idOf(webContents), all() })`, which `features/widgets.ts` fills in. `emit(event, payload)` sends to the main window and, when the event has the widget flag, to every open widget window. `emitTo(webContents, event, payload)` is added for `widgets:self-changed` and `system:sample`. The audience rule itself (caller kind against the spec) is a pure function with a test.

**Preload.** A widget window's bridge refuses channels without the flag before sending. Main remains the authority.

**Collections.** `electron/ipc/data.ts`: a widget caller may use `data:list` and `data:update` only for the collections in its `WidgetSpec.collections` (Tasks: `["tasks"]`); otherwise `Refused`. `data:changed` goes only to widgets whose `collections` list that collection (the allowlist limits reading as well as writing), so `emit` asks the audience rule per widget.

**Widget windows (`electron/features/widgets.ts`, pure part in `widgetsModel.ts`).**

- Registry `Map<WidgetId, BrowserWindow>`. `initWidgets({ showMain })` loads the file and, unless `hidden`, opens every widget marked open. `openWidget`, `closeWidget`, `updateWidget(id, patch)`, `setWidgetsHidden`, `resetWidgetPositions`, `widgetsSnapshot`, `closeAllWidgets` (shutdown), `hasOpenWidgets`.
- Window: the `WidgetSpec` size, `frame: false`, `resizable: false`, `maximizable: false`, `fullscreenable: false`, `skipTaskbar: true`, `show: false` then shown on `ready-to-show` (`showInactive`, so a widget never steals focus at startup), `backgroundColor` from `windowBackground`, the main window's `webPreferences` plus the `--app-widget` and `--app-theme` arguments. It loads `widget.html` from the same origin as the main page (`appUrl()` or the dev server). The theme background repaints on settings and `nativeTheme` changes as the main window's does; share that code, do not copy it.
- Applying state uses `effectiveState`. Top is `setAlwaysOnTop(true)`. Bottom is `type: "desktop"`, fixed at creation, so moving to or from bottom closes and reopens the window; `needsRecreate(before, after)` is pure. Locked is `setMovable(false)`. Opacity is `setOpacity`. All workspaces is `setVisibleOnAllWorkspaces`.
- Position: saved on `move` with the 500 ms debounce helper shared with the main window (`trackBounds`); restored only when `capabilities.position`, and fitted to the connected displays with `fitToDisplays` and the widget's own size as the minimum. A widget with no saved position opens where the OS puts it.
- Closing a widget window by any route (the menu, Alt+F4) marks it closed in the file. During quit or hide-all the open flags are kept.
- Context menu (`Menu.buildFromTemplate`, popped on the calling window): Layer ▸ (three radio items), Lock position, Show on all workspaces (checkboxes), separator, Open <app name>, Hide widget, separator, Quit <brand name>. Unavailable options are disabled. The template is built by a pure function with a test.
- A crashed widget page (`render-process-gone`) closes that window and logs; the widget stays marked open and returns at the next start.

**State file (`electron/store/widgetState.ts`).** `widgets.json` `{version, hidden, items}` through `readJson` and `writeJson`; always JSON whichever store backend is in use; a bad file reads as defaults and is overwritten at the next save. Not part of export or import. `data:reset` closes every widget and writes the defaults.

**Shared window-state helpers.** `fitToDisplays` in `windowStateShape.ts` takes an optional minimum size (default 720x480); `windowState.ts` gains `trackBounds(win, save)`, used by `trackWindowState` and the widgets.

**System sampling (`features/systemInfo.ts`).** Subscribers become a set of web contents. Sampling runs while at least one subscriber's window is visible and not minimised; each sample goes to the subscribers only. A subscriber that navigates or is destroyed is dropped.

**Lifecycle (`window.ts`, `main.ts`).** `showWindow()` opens the main window again when it has been closed (it takes the opener from `main.ts`). `window-all-closed` already does not fire while a widget is open, so the app stays alive; with every widget closed too, it quits as today. A quit (tray, menu, a widget's Quit) closes the widgets on the real shutdown path, after the close guard has let the quit through. The close guard and `closeToTray` keep their meaning for the main window only. Dialog parents (`files.ts`, `dataTransfer.ts`) keep using the main window. A deep link or second launch calls `showWindow()` first, as today, which now also covers "only widgets are open".

**Tray and command.** `tray.ts` gets a "Hide widgets" / "Show widgets" row (shown only when at least one widget is marked open); it takes the handlers from `main.ts` so it does not import the widget feature directly more than `timer.ts` imports the tray today. `shared/commands.ts` gets `shell.toggleWidgets` ("Hide or show widgets"), accelerator-only, in the View group; the builder picks a free accelerator.

### 3. Renderer

- `renderer/widget.html` and `renderer/widget/main.tsx` are a second Vite input (`build.rollupOptions.input`: `index.html` and `widget.html`). `appServe.ts` already serves any HTML in `dist-renderer` with the CSP. What `renderer/main.tsx` does before rendering (fonts, theme CSS, base styles, the `data-*` attributes) moves to `renderer/bootstrap.ts`; both entries import it. The widget entry does not import `shell/shell.css`.
- `renderer/widget/WidgetHost.tsx`: `useTheme`, an `ErrorBoundary`, `Suspense`, and the component for `window.app.widget` from `renderer/widget/registry.ts` (id → `lazy(() => import(...))`). `tests/widgetRegistry.test.ts` checks the registry keys against `WIDGET_IDS`. `useWidgetSelf()` gives the widget its state (`widgets:self`, `widgets:self-changed`).
- `renderer/widget/WidgetFrame.tsx` and `widget.css` (classes start `widget-`): the plate every widget sits in. A thin name strip with a "…" `IconButton` (calls `widgets:show-menu`); the whole plate is the drag region unless locked; buttons, checkboxes and links are `no-drag`. `onContextMenu` also calls `widgets:show-menu` where the event arrives.
- Widgets live beside the demo they belong to, so deleting a demo removes its widget: `renderer/apps/timer/TimerWidget.tsx`, `apps/system/SystemWidget.tsx`, `apps/tasks/TasksWidget.tsx`, `apps/news/NewsWidget.tsx`. `renderer/widget/clock/ClockWidget.tsx` has no demo. Each has its own CSS with the demo's prefix (`timer-widget-…`).
  - **Clock:** time (large), weekday and date. Redraws on the minute boundary, seconds not shown.
  - **Timer:** remaining time (large) from `endsAt`, label, and start/pause/resume/reset. Idle start uses the demo's last or default duration; the builder may add two or three presets if the plate has room.
  - **System meters:** CPU and memory as `BarStrip` or `BarList` with percentages, via `useSystem`.
  - **Tasks:** the first open tasks (as many as fit, about six) with checkboxes that complete them through `data:update`; a count of the rest. Reuses `tasksModel.ts`.
  - **News:** the top five cached headlines from `useNews` (feed `top`, no forced refresh on open); a click opens the article through `news:open`. Offline shows the cache or a one-line empty state.
- Reuse the demos' hooks and models and the common components (`Readout`, `BarStrip`, `BarList`, `Checkbox`, `List`, `StatusDot`, `IconButton`, `EmptyState`). Where a demo keeps logic inside its component that the widget also needs, move it to the demo's model or hook; do not copy it. A new common component needs a styleguide sheet; prefer not to add one.
- `renderer/settings/WidgetsSection.tsx` + `widgetsSectionModel.ts`, a new section in `SettingsScreen` between Appearance and Data: one row per widget (`Switch` to show it, then, while it is on, `Segmented` for the layer, `Switch` lock position, `Slider` opacity, `Switch` all workspaces), then "Hide all widgets" and "Reset positions". When `capabilities.reason` is set it is shown once above the rows, and each unavailable control is disabled. The X11 switch stays where it is; the reason sentence points to it.
- Look: instrument plates in the app's own vocabulary. Tokens only, 2 px radii, Barlow Condensed for numerals, one large readout per widget and everything else quiet, sentence-case copy, no motion except in answer to an action. No new colours.

### 4. Security

Widget windows have the main window's `webPreferences` (sandbox, context isolation, no node integration) and are covered by `lockDownContents` through `web-contents-created`. A widget's id is one of `WIDGET_IDS`, chosen by main at creation; the page cannot change it. A widget can call only flagged channels, and `data:*` only for its listed collections. `widgets:update` validates its patch (`v.oneOf` for the layer, booleans, a number clamped to 0.3..1); `widgets:set-open` takes `v.oneOf(WIDGET_IDS)`. The three widget-side channels take no arguments: the sender identifies the widget.

### 5. Tests and checks

- vitest: `healWidgetsFile`, `healWidgetPatch`, `widgetCapabilities`, `effectiveState`, `needsRecreate`, the context-menu template, the audience rule, the collection allowlist, `fitToDisplays` with a small minimum, the registry against `WIDGET_IDS`, the Settings section model; `tests/ipc.test.ts` keeps passing with the new part.
- e2e (`e2e/widgets.spec.ts`, both backends where data is involved): turning Clock on in Settings opens a second window; layer top gives `isAlwaysOnTop()` (the nested display is X11); a widget survives closing the main window, and a relaunch brings it back; a widget page calling an unflagged channel is refused; ticking a task in the Tasks widget shows in the main window.
- Capture: `node scripts/capture.mjs --widget <id>` screenshots a widget window instead of the main one (`devCapture.ts`).
- `pnpm theme:check` and `pnpm build:release` stay green.

### 6. Docs

`CLAUDE.md` (layout, a "Widgets" paragraph in How it fits together, security model, stored data, known gaps), `docs/guides/add-a-widget.md`, `docs/guides/remove-a-demo.md` (each demo's widget lines), `docs/guides/not-built.md` (multiple windows: what now exists), `CHANGELOG.md`, `TODO.md` (the owner checks).

## Left to the builder

Default sizes and exact layout of each widget; the accelerator for `shell.toggleWidgets`; names of private helpers; whether Timer shows presets; how many tasks fit.

## Owner checks (cannot be machine-verified)

Real stacking on GNOME under X11 (top and bottom against native Wayland windows); dragging, and lock; right-click on the plate; clicks on a bottom-layer widget; how opacity looks; position restore after a reboot; the tray row; behaviour on native Wayland; macOS and Windows at all.

## Decisions from the builder check

A reviewer read this document against the code. These are my calls on what it raised; none changes what the owner chose.

1. **News requests are superseded per window.** `features/news.ts` has one `latest` counter, so a widget's request would cancel the demo's and leave it loading. The counter becomes one per calling web contents (the caller is passed to the handler). Tested.
2. **News stays current.** Main emits a new widget-flagged event `news:changed` (payload: the feed) after each successful download; `useNews` re-lists from the cache when it arrives. The widget also re-requests every 15 minutes without forcing a refresh.
3. **Hide all, and the last widget.** Hide-all closes the widget windows and keeps their open flags. If the main window is closed at that moment it is reopened first, so the app is never alive with nothing on screen. Closing the last widget by hand while the main window is closed quits the app, as closing the last window does today.
4. **Getting a widget back.** Widget windows are not minimisable. "Show widgets" (tray, command) and turning a widget on in Settings raise every open widget without focusing it (`showInactive` and `moveTop`). "Reset positions" covers off-screen ones.
5. **No application-menu shortcuts in widgets.** Off Mac, widget windows call `setMenu(null)`, so Ctrl+W, reload and the app's commands do not act on a focused widget. Quit stays in the widget's context menu and the tray.
6. **Lock on Linux.** `setMovable` does nothing on Linux; there the lock holds because the locked plate is not a drag region. Alt+drag by the window manager can still move it: an owner check.
