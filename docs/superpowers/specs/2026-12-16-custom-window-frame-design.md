# Global UI: custom window frame and in-app menu

## Context

The app still sits inside the OS window frame: a native title bar, OS minimize/maximize/close buttons, and a native menu bar (File, Edit, View, Go, <app>, Window, Help). The owner wants the frame gone, so the app's own themed header is the top of the window. Window controls are drawn in-app with the theme tokens, and the native menus move into a themed `…` dropdown just left of those controls. Decided in brainstorming (2026-12-16):

- **Menu shape: cascading.** `…` opens File ▸ Edit ▸ View ▸ Go ▸ <App> ▸ Window ▸ Help ▸, and each submenu flies out to the side.
- **macOS: native.** Hidden title bar with the real traffic lights set into our header on the left. No custom min/max/close on Mac. The `…` menu still shows.
- **Approach A: one shared menu model.** The native menu stays installed but invisible, so every accelerator keeps working exactly as today (Ctrl+K, Ctrl+1–9, F11, Ctrl+, even inside text fields; on Mac it is still the system menu bar). The themed `…` menu is drawn from the same pure model, so the two cannot drift.

Rejected: B (the page owns every shortcut; rewrites tested key handling and risks clashes) and C (`Menu.popup()`; drawn by the OS, not themed).

Goals: no OS chrome on Windows/Linux; themed controls in all 5 themes × soft/hard × light/dark; every current menu entry reachable from `…` with its shortcut shown; close guard, close-to-tray and shortcuts unchanged.
Non-goals: a visible menu bar, Windows `titleBarOverlay`, a custom Mac menu, changing any shortcut.
Anti-goals: shortcuts that stop working; a menu that steals focus so Edit ▸ Paste pastes nowhere; a close button that skips the unsaved-changes guard; a raw colour outside `renderer/theme/`.

## Design

### 1. Shared menu model (`shared/menuModel.ts`, pure, tested)
Move the structure out of `electron/menuTemplate.ts` into data both sides read:
```ts
type MenuAction = "undo"|"redo"|"cut"|"copy"|"paste"|"selectAll"
  |"reload"|"forceReload"|"toggleDevTools"|"minimize"|"toggleMaximize"|"close"|"quit"|"about";
type MenuEntry =
  | { kind: "command"; command: CommandSpec }               // runs through the command registry
  | { kind: "action"; action: MenuAction; label: string; accelerator?: string }
  | { kind: "link"; key: LinkKey; label: string }
  | { kind: "separator" };
interface MenuGroup { label: string; entries: MenuEntry[] }
export function buildMenuModel(env: { mac: boolean; dev: boolean; context: MenuContext }): MenuGroup[];
```
- The groups and their order match today's: File, Edit, View (with dev Reload / Force reload / Toggle DevTools), Go, the active app, Window (Minimize, Maximize, Close), and Help (shell help, links, About on non-Mac).
- Move `menuAccelerator`, `ACCELERATOR` and `NAMED_ACCELERATOR` here from `electron/menuTemplate.ts`, so the native menu and the in-app menu show the same keys. Keep the accelerator de-duplication (`used`).
- `electron/menuTemplate.ts` keeps `sanitizeMenuContext` and becomes a thin map from the model to Electron's template: an action becomes a `role`, a command calls `send(id)`, a link calls `openLink`. On Mac, keep `appMenu`, `editMenu` and `windowMenu` roles so the system menu stays native. The existing `tests/main/menuTemplate.test.ts` must still pass, adjusted only where the shape moved; add `tests/menuModel.test.ts`.

### 2. Frameless window (`electron/window.ts`)
- Windows/Linux: `frame: false`. Call `w.setMenuBarVisibility(false)` and leave `autoHideMenuBar` off, so Alt never shows a menu bar and the accelerators of the hidden application menu still fire. Don't use `removeMenu()`, which would kill the accelerators.
- Mac: `titleBarStyle: "hidden"` with `trafficLightPosition` vertically centred in `--titlebar-h` (40 px).
- Emit `window:state-changed` on maximize/unmaximize/enter- and leave-full-screen/focus/blur.

### 3. IPC (`shared/ipc/app.ts`, `electron/ipc/app.ts`)
- `window:run`: `invoke<[MenuAction], void>()`, validated with `v.oneOf(MENU_ACTIONS)`.
  - Edit actions call `webContents.undo()`/`copy()` and so on.
  - `minimize`, `toggleMaximize` and `close` act on the window. `close` uses `w.close()`, so the close guard and close-to-tray apply unchanged.
  - `quit` is `app.quit()` (`before-quit` guard).
  - `about` is `app.showAboutPanel()`.
  - Dev actions are refused when `app.isPackaged`.
  - No path, URL or free text.
- `window:get-state`: `invoke<[], WindowFrameState>()`, where `WindowFrameState = { maximized, fullscreen, focused }`.
- `window:state-changed`: `event<WindowFrameState>()`.
- Page hook `useWindowFrame()` (renderer/hooks) reads the state once, then follows the event.

### 4. Common component `Menu` (`renderer/components/common/Menu.tsx` + `menuModel.ts` pure + styleguide sheet)
- Generic, knows nothing about commands. Its items are `{ id, label, shortcut?, disabled?, onSelect }`, `{ separator: true }` or `{ id, label, submenu: Item[] }`.
- The trigger is an icon button with `aria-haspopup="menu"`. The panel is `role="menu"` with `menuitem` rows.
- Keyboard:
  - ↑/↓ move and skip separators and disabled rows; Home/End jump to the ends.
  - → / Enter / Space open a submenu; ← closes it.
  - Enter / Space run an item.
  - Escape closes one level; on the top level it closes the menu and refocuses the trigger (through `useDismiss`, which already handles the stack).
  - Tab closes the menu.
- Pointer: hover opens a submenu after about 150 ms and keeps a short grace period crossing to the flyout. An outside pointerdown closes the menu.
- Focus: a row's `mousedown` calls `preventDefault`. When an item runs, the menu closes, focus goes back to whatever had it before the menu opened, and then `onSelect` runs. This is what makes Edit ▸ Paste land in the text field.
- Placement: the top panel lines up with the trigger's right edge. A flyout opens to the side that has room in the viewport (with `…` near the right edge, usually the left). Long lists (Go, an app's 30 commands) scroll inside `max-height`.
- Shortcuts are shown right-aligned and muted, through `formatKey(acc, IS_MAC)`.
- Styling uses the same tokens as `.dropdown-menu`/`.dropdown-item` (surface-raised, line, shadow-float, hover, focus ring, 2 px radius) and needs no motion. The panel and its rows are `-webkit-app-region: no-drag`, because they open over the title bar's drag area.
- `tests/styleguideCoverage.test.ts` requires the sheet: `renderer/apps/styleguide/entries/components/Menu.tsx`, a pre-opened example with one open submenu.

### 5. Title bar (`renderer/shell/TitleBar.tsx`, plus new `AppMenu.tsx`, `WindowControls.tsx`, `appMenuModel.ts`)
Layout (Windows/Linux):
```
[ Notes ·········· drag ·········· [⌕ Search commands Ctrl+K] (◐) (⚙) (…) │ ─  □  ✕ ]
```
- `.titlebar` is `-webkit-app-region: drag`; every button, popover, the palette button and the menu are `no-drag`.
- `appMenuModel.ts` (pure, tested) maps `buildMenuModel({ mac: IS_MAC, dev, context: menuContext(app, APPS) })` to `Menu` items:
  - A command runs `registry.run(id)` and is disabled when `!registry.has(id)`, the same rule the palette uses.
  - An action invokes `window:run`.
  - A link invokes `links:open`.
  - `dev` comes from `app:info.isPackaged`.
- `WindowControls`: minimize, maximize/restore (the icon follows `maximized`), close.
  - Each button is 46 px wide and the full `--titlebar-h` tall, flush to the right edge with no padding on the right. A 1 px `--line` divider separates them from the app actions.
  - Hover is `--hover`; the close button's hover is a `--danger` fill with `--danger-ink`.
  - Visible focus ring. `aria-label`s "Minimize", "Maximize"/"Restore", "Close".
  - Hidden on Mac and in fullscreen.
- When the window loses focus, the name and control icons drop to `--text-muted`, as native title bars do.
- On Mac, the header gets left padding to clear the traffic lights (via `data-platform` on `<html>` or a class).
- New icons in `Icon.tsx`: `more` (three dots, legible at 20 px), `minimize`, `maximize`, `restore`.
- New command `shell.menu` "Open menu", group View, accelerator `F10` (the Windows/Linux menu-bar key). It opens the `…` menu with focus on the first row. *(My call.)*

### 6. Docs
- CLAUDE.md: the Window, Commands and Security bullets (`window:run`), the Layout list, and Known gaps.
- CHANGELOG, under Unreleased.
- `docs/guides/` wherever "native menu" is named.
- Commit this design as `docs/superpowers/specs/2026-12-16-custom-window-frame-design.md`.

### 7. Decisions from the builder check
- **Overlays.** While `commandsEnabled` is false (a dialog, the palette or shortcut help is open), the `…` trigger is disabled. `appMenuModel` takes `commandsEnabled` as an input, the same gate `menu:command` already uses in `useShellCommands.ts`. The window controls and the drag area stay usable, and Close still goes through the guard. The dialog backdrop (`renderer/styles/overlays.css`) starts below the title bar (`top: var(--titlebar-h)`), so clicks on it are not swallowed as window drags. *(My call.)*
- **Mac `…` menu** gets an app group with "About <name>" and "Quit <name>" (actions `about` and `quit`), so nothing is missing in-app. The native Mac menu is unchanged (`appMenu` role). There are no `hide`/`hideOthers` actions. *(My call.)*
- **Resize edges (owner's decision):** if a frameless window cannot be resized from its edges on Linux, we add our own.
  - Electron's frameless view normally provides resize borders, so check first; build this only if the check fails.
  - The handles are thin invisible `no-drag` strips on the edges and corners (`renderer/shell/ResizeEdges.tsx`).
  - On pointerdown they call `window:resize-start` with the edge (an enum). Pointer deltas then go through `window:resize-move` (two ints, once per animation frame), and main applies them with `setBounds`, clamped to `MIN`. A pure `resizeModel.ts` with a test computes the new bounds from the edge and the delta.
  - On Wayland a client cannot move its own window, so only the right, bottom and bottom-right edges are offered there. This goes in Known gaps.
- **Accelerator fallback (my call, pre-approved):** if the hidden menu's accelerators do not fire in the frameless window, add a `before-input-event` matcher in main. It reuses `menuAccelerator` from the shared model and sends `menu:command`, the same path as today.

## Risks to verify (machine first, then a person)
- Accelerators of a hidden application menu in a frameless Linux window (fallback above).
- Edge resize (handles above), dragging, and double-click-to-maximize. These depend on the window manager and on X11 vs Wayland.
- The Mac traffic-light layout has never been built (as with the rest of the Mac target).

## Execution
1. Commit this design as the spec.
2. Run `superpowers:writing-plans` for the step-by-step plan.
3. Execute with `core:subagent-teams` (team sizing and models), `core:commit-checkpoints`, `core:dry-coding` and `frontend-design:frontend-design`, as the owner asked.

## Build order (commit checkpoints, subject tag `[global-ui]`, each passing `pnpm typecheck && pnpm test`)
1. `Docs:` the design spec.
2. `Main:` shared menu model; menuTemplate maps it; tests.
3. `Main:` frameless window, `window:run`/`window:get-state`/`window:state-changed`, validators; tests (ipc naming test).
4. `Shell:` `Menu` common component + pure keyboard model + styleguide sheet + icons; tests.
5. `Shell:` title bar: `AppMenu`, `WindowControls`, `useWindowFrame`, drag regions, `shell.menu`; `appMenuModel` test.
5b. (Only if the checks fail) `Main:` resize edges and/or the accelerator fallback, each with its pure test.
6. `Docs:` e2e (open `…` ▸ Go ▸ Notes navigates; controls present with labels), CLAUDE.md, CHANGELOG, guides.

Parallelism (subagent-teams at execution): after step 2, steps 3 (main) and 4 (Menu component) are independent and can run in separate worktrees. Step 5 integrates them. Use frontend-design guidance for steps 4–5 and dry-coding throughout: reuse `useDismiss`, `IconButton`, `formatKey`, `menuContext`, and the dropdown tokens.

## Verification
- `pnpm typecheck && pnpm test` (exit status checked, not piped); `pnpm theme:check`.
- `pnpm exec vite build --configLoader runner && pnpm build:electron`, then `node scripts/capture.mjs`:
  - home and an app sheet, dark and light (`--seed-light`), and at least Kraft and Gruvbox via a seeded `settings.json`;
  - `--eval` that opens `…` and a submenu, to screenshot the open menu;
  - `--eval 'window.app.invoke("window:get-state")'`.
- `pnpm test:e2e` (JSON and SQLite).
- `pnpm build:release` (styleguide leak check).
- Left for a person (added to Known gaps): Ctrl+K and F11 with the hidden menu, edge resize, drag, double-click maximize, and Edit ▸ Paste into a note.
