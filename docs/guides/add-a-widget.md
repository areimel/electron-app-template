# Add a widget (a floating window)

A widget is a small frameless window that sits outside the main window: the user turns it on in Settings > Widgets, drags it where they want it, and it keeps its place. There is one window per widget kind, so a widget is on or off. The window, its saved state, the Settings row and the context menu are generated from one entry in `shared/widgets.ts`; you write the component. The example below is called `habits` and belongs to an app of the same id; use your own ids. A widget with no app (like Clock) lives in `renderer/widget/<id>/` instead.

The id must be a member of `WIDGET_IDS`. Keep it the same as the app id when there is one.

## Files to touch

| File | What |
| --- | --- |
| `shared/widgets.ts` | the id in `WIDGET_IDS` and an entry in `WIDGETS` |
| `renderer/apps/habits/HabitsWidget.tsx` | the component; default export, wrapped in `WidgetFrame` |
| `renderer/apps/habits/habitsWidget.css` | styles, classes prefixed `habits-widget-` |
| `renderer/widget/registry.ts` | one lazy import in `WIDGET_COMPONENTS` |
| `shared/ipc/<part>.ts` | only if the widget needs a channel the widgets cannot call yet: add `{ widget: true }` |
| `tests/ipcAudience.test.ts` | the list of widget-flagged channels, if you flagged one |
| `tests/main/widgetsModel.test.ts`, `tests/widgets.test.ts` | only where they name the widgets (they derive from `WIDGET_IDS`; check after the change) |

## Steps

1. **Declare it.** In `shared/widgets.ts` add the id to `WIDGET_IDS` and an entry to `WIDGETS`:

   ```ts
   habits: { id: "habits", name: "Habits", width: 280, height: 220, appId: "habits", collections: ["habits"] },
   ```

   The size is fixed (widgets are not resizable); about 220 to 320 px wide suits the plate. `appId` is the sheet "Open in" goes to (null opens home). `collections` lists the collections the widget may read and update; leave it empty if it uses none. `Record<WidgetId, ...>` makes the type checker list every place that needs the new id.
2. **The component.** `HabitsWidget.tsx` default-exports a component whose root is `<WidgetFrame>`:

   ```tsx
   import { WidgetFrame } from "../../widget/WidgetFrame";
   import { useHabits } from "./useHabits";
   import "./habitsWidget.css";

   export default function HabitsWidget() {
     const { habits } = useHabits();
     return <WidgetFrame footer={`${habits.length} habits`}>...</WidgetFrame>;
   }
   ```

   `WidgetFrame` draws the plate: a name strip with a `…` menu button, the body and an optional footer, and the whole plate drags the window unless it is locked. Buttons, links, inputs and labels inside it are no-drag on their own; add the class `widget-no-drag` to anything else that needs the pointer. Use the demo's hook and model instead of writing new ones; if the logic you need is inside the demo's component, move it into a hook (like `useTimer.ts`) or a model (like `tasksModel.ts`) and import it from both. Use the common components (`Readout`, `BarList`, `Checkbox`, `Button`, `EmptyState`) and tokens only.
3. **No shell hooks.** A widget page has no `ShellContext`, so `useShell`, `useTitleInfo`, `useCommandHandlers` and `useNavigationGuard` do not work there. There are no toasts or confirm dialogs: log a failure with `console.error` and leave the display as it was. If a shared hook takes a callback for errors, pass one that logs (see `TimerWidget`).
4. **CSS.** `habitsWidget.css` imports nothing from the shell; classes start with the app id and `-widget-` (`habits-widget-list`). The plate's own classes are `widget-*` in `renderer/widget/widget.css`. One large readout and quiet text around it is the look of the existing widgets; sentence-case copy; no motion except in answer to an action.
5. **Register it.** In `renderer/widget/registry.ts` add `habits: lazy(() => import("../apps/habits/HabitsWidget")),`. `tests/widgetRegistry.test.ts` fails if the registry and `WIDGET_IDS` differ.
6. **Channels.** A widget window can call only channels declared with a widget flag in `shared/ipc/`; main refuses everything else (`Refused <channel>: not available to widgets`), and so does the preload. The flagged ones today are `settings:get`, `log:write`, `system:info`, `news:list` and `news:open`, every `timer:*` and `system:*` channel, `data:list`, `data:update`, and the events `settings:changed`, `data:changed`, `news:changed`, `timer:changed` and `system:sample`, plus the four widget-only `widgets:*` channels. To let a widget call a new channel, flag it: `"habits:list": invoke<[], Habit[]>({ widget: true }),` (`{ widget: "only" }` is for channels only widgets may call, which take no id because the sender is the widget). A flagged `event` also reaches every open widget window through `emit`; use `emitTo(contents, ...)` for one window. Then add the channel to the list in `tests/ipcAudience.test.ts`, which names every flagged channel exactly, so a channel cannot become widget-callable by accident. Never flag a channel that takes a path, a URL or a command, and think twice about one that writes. See `add-an-ipc-channel.md`; the handler gets a `CallContext` (`{ caller, sender }`) as its last argument if it needs to know who asked.
7. **Collections.** `data:list` and `data:update` work from a widget only for the collections in its `WidgetSpec.collections`, and `data:changed` reaches only widgets that list the collection. `data:create`, `data:remove` and the others stay main-window only. `useCollection("habits")` works in a widget as it does in a sheet; use its `update`, not `remove`.
8. **Look at it.** `pnpm exec vite build --configLoader runner && pnpm build:electron`, then `node scripts/capture.mjs --widget habits --out habits.png --seed`. `--widget <id>` screenshots that widget's window instead of the main one and opens it if the profile has it closed; `--keys` and `--eval` go to the widget page. Seed positions or options by writing `widgets.json` into the profile (`CLAUDE.md`, "Verifying without a person"). `e2e/widgets.spec.ts` is the end-to-end spec for the widgets; add a case there if your widget has a behaviour worth a test.
9. **Website and docs.** If the new demo has a widget worth listing, `website/src/config/content.ts` is where the site lists features. Add a line to `CHANGELOG.md`.

## Checklist

- [ ] `pnpm typecheck && pnpm test` exit 0
- [ ] `pnpm dev`: Settings > Widgets lists the widget; turning it on opens a window, dragging it moves it, closing the main window leaves it running, the next start brings it back where it was
- [ ] the `…` button and a right-click on the plate show the menu (layer, lock, all workspaces, open in the app, hide, quit)
- [ ] it reads well in every theme, soft and hard, light and dark, and at opacity 0.3
- [ ] empty, loading and error states are drawn in the fixed size, with nothing clipped

## How it works

- **One page, one window per kind.** Main (`electron/features/widgets.ts`) keeps a map from widget id to window. Each window loads `widget.html` with `--app-widget=<id>`; the preload exposes it as `window.app.widget`, and `WidgetHost` renders the registry's component for it. The page is light on purpose: fonts, theme and base styles (`renderer/bootstrap.ts`), but no shell.
- **State.** `widgets.json` holds `open`, position, `layer`, `locked`, `opacity` and `allWorkspaces` for each widget, and a `hidden` flag for hide-all. A widget reads its own with `useWidgetSelf` (`widgets:self` and `widgets:self-changed`); Settings uses `useWidgets` (`widgets:list` and `widgets:changed`).
- **What main applies** is `effectiveState(state, capabilities)`. `top` is always-on-top; `bottom` is a `type: "desktop"` window, which is fixed at creation, so changing to or from it closes the window and opens another; a bottom widget is on every workspace. The position is saved 500 ms after a move.
- **Who may call what.** `handle` finds the caller (`callerOf`): the main window, a widget window, or nobody. A widget gets only flagged channels, and its collections only as listed.
- **Shared data.** A widget shows the same main-side state as its demo (the Timer lives in main, System info samples for every subscriber, News shares one download), so the two never disagree.

## Limits

- One window per kind: no two Timers. The size is fixed per kind.
- Linux needs X11 for position restore, layers, all workspaces and opacity. On native Wayland the app cannot place or layer its own windows, so the widget still opens and can be dragged by hand, and Settings shows those options disabled with the reason and a pointer to the X11 switch (Settings > Behaviour). Windows has no bottom layer and no all-workspaces option.
- A widget cannot use dialogs, launch options, window actions or other collections, and has no menu bar or keyboard shortcuts of the app.
- Each open widget is its own renderer process: roughly 60 to 100 MB.
- Not built: click-through, snap to grid, start at login, several instances of one widget.
