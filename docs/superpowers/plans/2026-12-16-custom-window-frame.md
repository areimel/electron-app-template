# Custom window frame and in-app menu: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the OS frame on Windows and Linux. The app's header gets themed minimize/maximize/close buttons and a cascading `…` menu drawn from the same model as the (now hidden) native menu.

**Architecture:**
- One pure model, `shared/menuModel.ts`, describes every menu group and entry. Main maps it to the native application menu: hidden on Windows/Linux but still firing accelerators, and the system menu bar on Mac. The page maps the same model to a new generic `Menu` component.
- Window actions and edit actions go through one allowlisted channel, `window:run`. Frame state (maximized, fullscreen, focused) is pushed with `window:state-changed`.

**Tech Stack:** Electron 45, React 19, TypeScript strict, vitest, Playwright e2e, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-16-custom-window-frame-design.md`

## Global Constraints

- Every commit passes `pnpm typecheck && pnpm test`; check the exit status, never pipe a gate through `tail` or `grep`.
- Commit subjects start with `[global-ui]` and the area (`Main:`, `Shell:`, `Docs:`). Bodies say what changed and why, then end with the session's attribution lines.
- No raw hex or rgba outside `renderer/theme/`; use the semantic tokens only. Corner radius 2 px (`--r`). Sentence-case copy. Visible keyboard focus. No motion, except in answer to an action and never under `prefers-reduced-motion`.
- `shared/` imports neither `electron` nor React. `electron/` never imports from `renderer/`.
- Branching logic lives in pure modules (`*Model.ts`, `*Nav.ts`) with a vitest test; components and hooks stay thin. Files stay under about 300 lines.
- New IPC channels are declared in `shared/ipc/app.ts`, handled with a `v.*` validator in `electron/ipc/app.ts`, and named `window:<verb-kebab>`. No channel takes a path, a URL or free text.
- Shortcuts do not change. The native menu is never removed (`removeMenu()` is forbidden); it is hidden with `setMenuBarVisibility(false)` on Windows/Linux.
- Close always goes through `w.close()`, so the unsaved-changes guard and close-to-tray still apply.
- A new common component needs a styleguide sheet in `renderer/apps/styleguide/entries/components/<Name>.tsx` (`tests/styleguideCoverage.test.ts`).
- CSS classes for the shell use the `titlebar-` prefix; the common component uses `menu-`.

## Review Focus

1. **Edit ▸ Paste while a note's text field had focus.** The text must land in that field. The menu must return focus before the action runs (Task 3 test `restores focus before onSelect`).
2. **Clicking Close with an unsaved Editor.** The confirm dialog must appear, and the backdrop must not cover the title bar (Task 4 CSS; Task 6 e2e `close button asks when the editor has unsaved changes`).
3. **A `…` menu opened while the palette or a dialog is open.** The trigger is disabled; no command runs behind a dialog (Task 4 test `disables the trigger while commands are off`).
4. **A submenu with 30 app commands in a 480 px tall window.** It scrolls inside the viewport instead of running off-screen (Task 3 CSS: `max-height: calc(100vh - var(--titlebar-h) - var(--sp-4))`; check by capture in Task 5).
5. **The same accelerator in the native menu and an app command (e.g. Ctrl+K).** Both menus show it only once, on the first entry (Task 1 test `drops a repeated accelerator in both`).

---

## File structure

| File | Responsibility |
| --- | --- |
| `shared/menuModel.ts` (new) | `MenuAction`, `MENU_ACTIONS`, `MenuEntry`, `MenuGroup`, `buildMenuModel`, `menuAccelerator`, `ACCELERATOR`, `NAMED_ACCELERATOR` |
| `electron/menuTemplate.ts` | `sanitizeMenuContext` (unchanged); `buildTemplate` becomes a map from the model to Electron's template |
| `electron/window.ts` | frameless options, `windowFrameState()`, the state-change emits, `runWindowAction()` |
| `shared/ipc/app.ts`, `electron/ipc/app.ts` | `window:run`, `window:get-state`, `window:state-changed` |
| `renderer/hooks/useWindowFrame.ts` (new) | the page's view of the frame state |
| `renderer/components/common/Menu.tsx` + `menuNav.ts` (new) | generic cascading menu button + pure keyboard/placement logic |
| `renderer/components/common/menu.css`, or a section in `renderer/styles/overlays.css` | menu styles (overlays.css if it stays under 300 lines) |
| `renderer/apps/styleguide/entries/components/Menu.tsx` (new) | styleguide sheet |
| `renderer/components/common/Icon.tsx` | icons `more`, `minimize`, `maximize`, `restore` |
| `renderer/shell/appMenuModel.ts` (new) | model groups → `MenuItem[]` |
| `renderer/shell/AppMenu.tsx`, `WindowControls.tsx` (new) | the `…` menu and the min/max/close buttons |
| `renderer/shell/TitleBar.tsx`, `AppShell.tsx`, `useShellCommands.ts`, `shell.css` | wiring, drag regions, `shell.menu` |
| `shared/commands.ts` | `shell.menu` command |

---

### Task 1: Shared menu model, native menu built from it

**Files:**
- Create: `shared/menuModel.ts`, `tests/menuModel.test.ts`
- Modify: `electron/menuTemplate.ts` (move `ACCELERATOR`, `NAMED_ACCELERATOR`, `menuAccelerator` out; re-export them so the imports keep working), `tests/main/menuTemplate.test.ts` (only the assertions whose shape moved)

**Interfaces:**
- Produces (`shared/menuModel.ts`):
  ```ts
  export const MENU_ACTIONS = ["undo","redo","cut","copy","paste","selectAll","reload","forceReload","toggleDevTools",
    "minimize","toggleMaximize","close","quit","about"] as const;
  export type MenuAction = (typeof MENU_ACTIONS)[number];
  export const DEV_ACTIONS: readonly MenuAction[] = ["reload","forceReload","toggleDevTools"];
  export interface MenuAccel { accelerator: string; registerAccelerator: boolean }
  export type MenuEntry =
    | { kind: "command"; command: CommandSpec; accel?: MenuAccel }
    | { kind: "action"; action: MenuAction; label: string; accel?: MenuAccel }
    | { kind: "link"; key: LinkKey; label: string }
    | { kind: "separator" };
  export type MenuGroupId = "app" | "file" | "edit" | "view" | "go" | "active" | "window" | "help";
  export interface MenuGroup { id: MenuGroupId; label: string; entries: MenuEntry[] }
  export function buildMenuModel(env: { mac: boolean; dev: boolean; context: MenuContext }): MenuGroup[];
  export function menuAccelerator(c: CommandSpec): MenuAccel | null;   // moved unchanged
  export const ACCELERATOR: RegExp; export const NAMED_ACCELERATOR: RegExp;  // moved unchanged
  ```
- Produces (`electron/menuTemplate.ts`): `buildTemplate(env: MenuEnv)` keeps its signature. `MenuEnv` gains nothing.

Model rules (from the spec and today's `buildTemplate`):
- **Group order:** `app` (Mac only; label `brand.name`; About, separator, Quit), File, Edit, View, Go, `active` (only when `context.app`; label = the app's name), Window, Help.
- **File:** the shell File commands, a separator, then `close` on Mac or `quit` off Mac.
- **Edit:** undo, redo, separator, cut, copy, paste, separator, selectAll.
- **View:** the shell View commands, plus (dev only) a separator, reload, forceReload, toggleDevTools.
- **Go:** the shell Go commands, a separator, then `goCommands(context.apps)`.
- **Window:** minimize, toggleMaximize (label "Maximize"), close.
- **Help:** the shell Help commands, a separator, the three links (`website` "Website", `issues` "Report an issue", `source` "Source code"); off Mac also a separator and the `about` action, "About <brand.name>".
- **Action labels and accelerators** (`registerAccelerator: true`):

  | Action | Label | Accelerator |
  | --- | --- | --- |
  | undo | Undo | `CmdOrCtrl+Z` |
  | redo | Redo | `CmdOrCtrl+Shift+Z` |
  | cut | Cut | `CmdOrCtrl+X` |
  | copy | Copy | `CmdOrCtrl+C` |
  | paste | Paste | `CmdOrCtrl+V` |
  | selectAll | Select all | `CmdOrCtrl+A` |
  | reload | Reload | `CmdOrCtrl+R` |
  | forceReload | Force reload | `CmdOrCtrl+Shift+R` |
  | toggleDevTools | Toggle developer tools | `CmdOrCtrl+Shift+I` |
  | minimize | Minimize | `CmdOrCtrl+M` |
  | close | Close window | `CmdOrCtrl+W` |
  | quit | Quit | `CmdOrCtrl+Q` |
  | about | About … | none |
  | toggleMaximize | Maximize | none |

- `command` entries skip `menu: false`. Accelerators are de-duplicated across the whole model in group order: the first entry keeps a repeated accelerator, later ones get no `accel`.
- **`buildTemplate` mapping:**
  - an action becomes `{ role, label, accelerator, registerAccelerator }`. Electron has no maximize role off Mac and the native menu is hidden there, so `toggleMaximize` is left out of the native template;
  - a command becomes `{ label, click: send(id), accelerator?, registerAccelerator? }`;
  - a link becomes `{ label, click: openLink(key) }`;
  - a separator becomes `{ type: "separator" }`.
  - On Mac the `app`, `edit` and `window` groups map to `{ role: "appMenu" }`, `{ role: "editMenu" }` and `{ role: "windowMenu" }`, and Help keeps `role: "help"`.

- [ ] **Step 1: Write the failing tests** in `tests/menuModel.test.ts`:
  - `orders the groups`: ids for a non-Mac model with an app are `["file","edit","view","go","active","window","help"]`; with `mac: true`, `"app"` is first.
  - `ends File with quit off Mac and close on Mac`.
  - `adds dev actions to View only in dev`: `DEV_ACTIONS` are present only when `dev: true`.
  - `gives edit actions their accelerators`: `paste` has `{ accelerator: "CmdOrCtrl+V", registerAccelerator: true }`.
  - `drops a repeated accelerator in both`: an app command with `accelerator: "CmdOrCtrl+K"` has no `accel`, and `shell.palette` keeps it.
  - `skips menu: false commands`.
  - `puts About in Help off Mac and in the app group on Mac`.
  - `builds Go from the registry with CmdOrCtrl+1..9`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/menuModel.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `shared/menuModel.ts`.** Move the three accelerator exports from `electron/menuTemplate.ts` and re-export them there.
- [ ] **Step 4: Rewrite `buildTemplate`** as the mapping above. Update `tests/main/menuTemplate.test.ts`:
  - the non-Mac order becomes `["File","Edit","View","Go","Notes","Window","Help"]`, and Mac keeps the `editMenu`/`windowMenu` roles;
  - add `maps edit actions to roles with their accelerators`, where non-Mac Edit ▸ Paste is `{ role: "paste", accelerator: "CmdOrCtrl+V" }`.
  - Every other existing assertion stays as it is.
- [ ] **Step 5: Run** `pnpm typecheck && pnpm test`. Expected: exit 0.
- [ ] **Step 6: Commit** `[global-ui] Main: build the native menu from a shared menu model`.

---

### Task 2: Frameless window and window IPC

**Files:**
- Modify: `electron/window.ts`, `shared/ipc/app.ts`, `electron/ipc/app.ts`
- Create: `renderer/hooks/useWindowFrame.ts`, `electron/windowActions.ts` (pure: action → which method to call; it receives a narrow interface, not Electron), `tests/main/windowActions.test.ts`

**Interfaces:**
- Consumes: `MENU_ACTIONS`, `DEV_ACTIONS`, `MenuAction` (Task 1).
- Produces:
  - `shared/ipc/app.ts`:
    ```ts
    export interface WindowFrameState { maximized: boolean; fullscreen: boolean; focused: boolean }
    "window:run": invoke<[MenuAction], void>()
    "window:get-state": invoke<[], WindowFrameState>()
    "window:state-changed": event<WindowFrameState>()
    ```
  - `electron/windowActions.ts`:
    ```ts
    export interface ActionTarget { undo(): void; redo(): void; cut(): void; copy(): void; paste(): void; selectAll(): void;
      reload(): void; reloadIgnoringCache(): void; toggleDevTools(): void; minimize(): void; isMaximized(): boolean;
      maximize(): void; unmaximize(): void; close(): void; quit(): void; showAbout(): void }
    export function runAction(a: MenuAction, t: ActionTarget, packaged: boolean): void   // throws Error("Not available in this build") for DEV_ACTIONS when packaged
    ```
  - `renderer/hooks/useWindowFrame.ts`: `export function useWindowFrame(): WindowFrameState`. The initial value is `{ maximized: false, fullscreen: false, focused: true }`; it then reads `window:get-state` once and follows `window:state-changed`, with an `alive` flag so a late answer cannot overwrite a newer event.

- [ ] **Step 1: Write the failing tests** in `tests/main/windowActions.test.ts`, using a mock `ActionTarget` with `vi.fn()`s:
  - `paste calls paste`;
  - `toggleMaximize unmaximizes a maximized window and maximizes otherwise`;
  - `close calls close (the guarded path)`;
  - `refuses dev actions when packaged`, where `runAction("reload", t, true)` throws `"Not available in this build"` and `reload` is not called;
  - `allows dev actions in dev`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/main/windowActions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `runAction`** as one `switch` over the actions.
- [ ] **Step 4: Window options** in `createWindow`:
  - off Mac: `frame: false`, then `w.setMenuBarVisibility(false)` after construction;
  - on Mac: `titleBarStyle: "hidden"`, `trafficLightPosition: { x: 14, y: 12 }`.
  - Add `export function windowFrameState(): WindowFrameState`. For a missing window it returns `{ maximized: false, fullscreen: false, focused: false }`.
  - Emit `window:state-changed` with `windowFrameState()` on `maximize`, `unmaximize`, `enter-full-screen`, `leave-full-screen`, `focus` and `blur`.
- [ ] **Step 5: Handlers** in `electron/ipc/app.ts`:
  - `handle("window:run", v.args(v.oneOf(MENU_ACTIONS)), (a) => …)` builds the `ActionTarget` from `getWindow()` and its `webContents`. `quit` is `app.quit()` and `showAbout` is `app.showAboutPanel()`. A missing window is a no-op, except for `quit` and `about`.
  - `handle("window:get-state", v.none, windowFrameState)`.
- [ ] **Step 6: Write `useWindowFrame`.**
- [ ] **Step 7: Run** `pnpm typecheck && pnpm test`. Expected: exit 0; `tests/ipc.test.ts` accepts the three names.
- [ ] **Step 8: Commit** `[global-ui] Main: frameless window and window:run / window:get-state / window:state-changed`.

---

### Task 3: `Menu` common component, icons and styleguide sheet

Independent of Task 2; it can run in parallel after Task 1.

**Files:**
- Create: `renderer/components/common/Menu.tsx`, `renderer/components/common/menuNav.ts`, `tests/menuNav.test.ts`, `renderer/apps/styleguide/entries/components/Menu.tsx`
- Modify: `renderer/components/common/Icon.tsx`, `renderer/styles/overlays.css` (or a new `renderer/styles/menu.css` imported from `renderer/styles/index.css` if overlays.css would pass 300 lines)

**Interfaces:**
- Produces (`menuNav.ts`, pure):
  ```ts
  export type MenuItem =
    | { kind: "item"; id: string; label: string; shortcut?: string; disabled?: boolean; onSelect(): void }
    | { kind: "submenu"; id: string; label: string; items: MenuItem[]; disabled?: boolean }
    | { kind: "separator" };
  export function isActionable(item: MenuItem): boolean;          // not a separator, not disabled
  export function stepIndex(items: readonly MenuItem[], from: number, dir: 1 | -1): number;  // wraps; -1 if none actionable
  export function edgeIndex(items: readonly MenuItem[], edge: "first" | "last"): number;
  export function flyoutSide(row: { left: number; right: number }, panelWidth: number, viewportWidth: number): "left" | "right";
  // "right" if row.right + panelWidth <= viewportWidth, else "left" if row.left - panelWidth >= 0, else whichever side has more room
  ```
- Produces (`Menu.tsx`):
  ```ts
  interface MenuProps {
    icon: IconName; label: string; title?: string; items: MenuItem[];
    disabled?: boolean;
    open?: boolean; onOpenChange?(open: boolean): void;   // controlled when `open` is given (shell.menu uses it)
    defaultOpen?: boolean; defaultPath?: string[];          // styleguide only: pre-open, and pre-open these submenu ids
    className?: string;
  }
  export function Menu(p: MenuProps): JSX.Element;
  ```
- Icons (24 grid, square caps, each one `d`):
  - `more`: `"M4.5 11h2v2h-2z M11 11h2v2h-2z M17.5 11h2v2h-2z"`
  - `minimize`: `"M6 12h12"`
  - `maximize`: `"M6 6h12v12H6z"`
  - `restore`: `"M6 9h9v9H6z M9 9V6h9v9h-3"`

Behaviour, all from the spec:
- **Trigger:** an `.icon-btn` with `aria-haspopup="menu"` and `aria-expanded`.
- **Panel:** `role="menu"`; rows are `role="menuitem"`, and a submenu row has `aria-haspopup="menu"` and `aria-expanded`.
- **Keyboard:**
  - ↑/↓ use `stepIndex`; Home/End use `edgeIndex`.
  - → / Enter / Space open a submenu and focus its first row; ← closes it and refocuses its row.
  - Enter / Space run an item.
  - Tab closes everything.
  - Escape closes one level. Register each open level with `useDismiss` so Escape closes only the topmost; on the root it refocuses the trigger.
- **Pointer:**
  - Hovering a submenu row opens it after 150 ms. Hovering another row in the parent closes the open one after 250 ms, and that close is cancelled if the pointer enters the flyout.
  - An outside pointerdown closes everything.
- **Focus:**
  - Rows call `preventDefault` on `mousedown`.
  - The menu remembers `document.activeElement` when it opens (if that is not the trigger).
  - On select: close, refocus the remembered element if it is still connected (otherwise the trigger), then call `onSelect` on the next microtask.
- **Placement:**
  - The root panel is absolute, aligned to the trigger's right edge.
  - A flyout uses `flyoutSide` (measured in a layout effect) and is positioned beside its row.
  - Panels have `max-height: calc(100vh - var(--titlebar-h) - var(--sp-4))` and `overflow-y: auto`.
- **Look:** use the tokens of `.dropdown-menu`/`.dropdown-item`.
  - The shortcut is right-aligned in `--text-muted` with `margin-left: auto; padding-left: var(--sp-5)`.
  - A submenu row ends in `chevronRight` (14 px).
  - A separator is a 1 px `--line` rule.
  - Disabled rows use the same opacity as `.btn:disabled`.
  - Every panel and row has `-webkit-app-region: no-drag`, and so does the trigger.
  - No animation.

- [ ] **Step 1: Write the failing tests** in `tests/menuNav.test.ts`:
  - `stepIndex skips separators and disabled items and wraps`;
  - `stepIndex returns -1 when nothing is actionable`;
  - `edgeIndex finds the first and last actionable`;
  - `flyoutSide prefers the right, falls back to the left, then to the roomier side`, with exact numbers, e.g. `flyoutSide({left:900,right:1100},240,1280)` → `"left"` and `flyoutSide({left:100,right:300},240,1280)` → `"right"`.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/menuNav.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `menuNav.ts`.**
- [ ] **Step 4: Implement `Menu.tsx`** and its CSS. Reuse `useDismiss`, `Icon` and the `.icon-btn` class; write no new dismiss logic.
- [ ] **Step 5: Add the four icons and the styleguide sheet.** Use family `"overlays"` and `source: "renderer/components/common/Menu.tsx"`. Specimens:
  - "Closed";
  - "Open" (`defaultOpen`, with a separator, a disabled row and shortcuts);
  - "Open with a submenu" (`defaultPath={["edit"]}`, `minHeight` that fits both).
  
  `notFor` points at Dropdown (pick a value) and Popover (controls). Use the Popover sheet as the template.
- [ ] **Step 6: Run** `pnpm typecheck && pnpm test`. Expected: exit 0, and the styleguide coverage test passes.
- [ ] **Step 7: Commit** `[global-ui] Shell: Menu component with cascading submenus, window icons`.

---

### Task 4: Title bar integration

**Files:**
- Create: `renderer/shell/appMenuModel.ts`, `tests/appMenuModel.test.ts`, `renderer/shell/AppMenu.tsx`, `renderer/shell/WindowControls.tsx`
- Modify: `shared/commands.ts` (add `shell.menu`), `renderer/shell/TitleBar.tsx`, `renderer/shell/AppShell.tsx`, `renderer/shell/useShellCommands.ts`, `renderer/shell/shell.css`, `renderer/styles/overlays.css` (backdrop), `renderer/main.tsx` or `App.tsx` (`data-platform` on `<html>`), `tests/commands.test.ts` if it pins `SHELL_COMMANDS`

**Interfaces:**
- Consumes: `buildMenuModel`, `MenuGroup`, `MenuAction` (Task 1); `useWindowFrame`, `window:run` (Task 2); `Menu`, `MenuItem` (Task 3); `menuContext` (`renderer/shell/commandTable.ts`); `formatKey` and `keysOf` (`shared/commands.ts`).
- Produces:
  ```ts
  // renderer/shell/appMenuModel.ts
  export interface AppMenuDeps { mac: boolean; hasHandler(id: string): boolean; run(id: string): void;
    runAction(a: MenuAction): void; openLink(k: LinkKey): void }
  export function toMenuItems(groups: readonly MenuGroup[], d: AppMenuDeps): MenuItem[];
  ```
  - Each group becomes a `submenu` with `id` = the group id; an empty group is dropped.
  - A command becomes an `item` with `id` = the command id, disabled when `!d.hasHandler(id)`, and `shortcut` = `formatKey(keysOf(cmd)[0], mac)` only when the entry has `accel`.
  - An action becomes an `item` with `id` = `action:<name>` and `shortcut` = `formatKey(accel.accelerator, mac)`.
  - A link becomes an `item` with `id` = `link:<key>`.
  - Leading, trailing and doubled separators are dropped.
- `shared/commands.ts`: add `{ id: "shell.menu", label: "Open menu", group: "View", accelerator: "F10", palette: false }` to `SHELL_COMMANDS`.
- `AppMenu` props: `{ app: AppDefinition | null; registry: HandlerRegistry; commandsEnabled: boolean; open: boolean; onOpenChange(o: boolean): void; title: string }`.
  - `dev` = `!info.isPackaged` from one `app:info` call (default `false` until it answers).
  - Renders `<Menu icon="more" label="Menu" title={title} disabled={!commandsEnabled} …/>`.
- `WindowControls` props: none. It uses `useWindowFrame()` and renders nothing when `IS_MAC` or `fullscreen` is set.

- [ ] **Step 1: Write the failing tests** in `tests/appMenuModel.test.ts`, with a `buildMenuModel` fixture and stub deps:
  - `makes one submenu per group in order`;
  - `disables commands without a handler`;
  - `shows the command's own key, formatted`: the `shell.shortcuts` row shows `"?"`, and the Go ▸ Notes row shows `"Ctrl+1"` with `mac: false`;
  - `runs actions through runAction`: selecting Edit ▸ Paste calls `runAction("paste")`;
  - `runs links through openLink`;
  - `drops stray separators`.
  
  Also `disables the trigger while commands are off`. Keep it pure: assert that `AppMenu` forwards `disabled={!commandsEnabled}` by testing a small exported helper, `menuTriggerProps(commandsEnabled)`, if the logic grows past a prop pass-through; otherwise cover it in the Task 6 e2e.
- [ ] **Step 2: Run** `pnpm exec vitest run tests/appMenuModel.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `appMenuModel.ts`, `AppMenu.tsx` and `WindowControls.tsx`.**
  - The buttons are `IconButton`s with the labels "Minimize", "Maximize" or "Restore" (from `maximized`), and "Close", each calling `window:run` through `fire()` from `renderer/shell/ipcSafe.ts`.
  - The control icons are `minimize`, `maximize`/`restore` and `close`, at 16 px.
- [ ] **Step 4: Wire it up.**
  - **`AppShell`** owns `const [menuOpen, setMenuOpen] = useState(false)`. It passes `commandsEnabled = !paletteOpen && !helpOpen && !confirm.open` to `TitleBar`/`AppMenu`, and passes `openMenu` into `useShellCommands`.
  - **`useShellCommands`** registers `"shell.menu": openMenu`.
  - **`TitleBar`** renders `AppMenu` after the settings button. Then come `<span className="titlebar-divider" />` and `<WindowControls />`, both only when not Mac and not fullscreen. It adds `is-blurred` when `!focused`.
- [ ] **Step 5: CSS** in `shell.css`:
  - `.titlebar`: `-webkit-app-region: drag`, padding-right `0` off Mac, `padding-left: 78px` under `html[data-platform="darwin"]`.
  - `.titlebar button, .titlebar .popover, .titlebar .menu`: `-webkit-app-region: no-drag`.
  - `.titlebar-divider`: 1 px × 20 px, `--line`, margin `0 var(--sp-2)`.
  - `.titlebar-winctl`: 46 px × `var(--titlebar-h)`, `--r: 0`, hover `--hover`. `.titlebar-winctl.is-close:hover` gets `background: var(--danger); color: var(--danger-ink)`. A focus-visible ring with `outline-offset: -2px`.
  - `.titlebar.is-blurred .titlebar-name, .titlebar.is-blurred .titlebar-winctl` use `color: var(--text-muted)`.
  - In `overlays.css`, `.dialog-backdrop` uses `inset: var(--titlebar-h) 0 0 0`; the `.is-inline` variant stays unchanged.
  - Set `document.documentElement.dataset.platform = window.app.platform` in `renderer/main.tsx`.
- [ ] **Step 6: Run** `pnpm typecheck && pnpm test && pnpm theme:check`. Expected: exit 0.
- [ ] **Step 7: Commit** `[global-ui] Shell: in-app window controls and the … menu in the title bar`.

---

### Task 5: Verify by machine; build the fallbacks only if needed

- [ ] **Step 1: Build** with `pnpm exec vite build --configLoader runner && pnpm build:electron`. Expected: exit 0.
- [ ] **Step 2: Capture** to `/tmp/claude-1000/s/713423185438/scratchpad/` and read each PNG:
  - home dark (`--seed`) and light (`--seed-light`);
  - Notes (`--link app-template://open/notes`);
  - a seeded Kraft and Gruvbox profile (`settings.json` from CLAUDE.md);
  - the open menu: `--eval 'document.querySelector("[aria-label=Menu]").click(); new Promise(r=>setTimeout(r,300))'`, then `--keys Right`, or an eval that dispatches ArrowRight;
  - `--eval 'window.app.invoke("window:get-state")'` (expect a `[eval]` log line with the three booleans).
  
  What to check: no OS frame, controls flush right, close hover red, menu legible, flyout inside the window.
- [ ] **Step 3: Accelerator check.**
  1. Add the e2e test `Ctrl+K opens the palette with the hidden menu` (Task 6 file) and run it.
  2. If it fails, run the same test on `main` (`git stash`-free: check out `main` in a temporary worktree). If it also fails there, the harness cannot exercise menu accelerators: record that and leave it to a person.
  3. If it passes on `main` and fails here, build the pre-approved fallback:
     - `electron/acceleratorMatch.ts`, pure: `matchAccelerator(input: { key: string; control: boolean; meta: boolean; shift: boolean; alt: boolean }, accels: readonly { accelerator: string; id: string }[], mac: boolean): string | undefined`, with a test;
     - a `before-input-event` hook in `window.ts` that sends `menu:command` for a match from the current model's registered command accelerators;
     - commit `[global-ui] Main: match menu accelerators when the frameless menu cannot`.
- [ ] **Step 4: Resize edges.** These cannot be checked in the nested display, which has no window manager. Ask the owner to run `pnpm dev` and drag an edge. Build `ResizeEdges` (spec §7) only if they report it does not resize; that work gets its own pure `resizeModel.ts` test and commit.

---

### Task 6: e2e and docs

**Files:**
- Create: `e2e/frame.spec.ts`
- Modify: `CLAUDE.md`, `CHANGELOG.md` (Unreleased), any `docs/guides/*.md` that says "native menu" (`grep -rln "native menu" docs/guides`), `docs/guides/not-built.md` if it lists a custom title bar

- [ ] **Step 1: Write `e2e/frame.spec.ts`**, using the fixtures in `e2e/app.ts`:
  - `window controls are present`: buttons "Minimize", "Maximize", "Close" are visible.
  - `the … menu navigates`: click "Menu", hover/click menuitem "Go", click menuitem "Go to Tasks"; `expectText(page, "Review the pull request")`.
  - `the menu is disabled while the palette is open`: open the palette with the "Search commands" button, then expect "Menu" to be disabled.
  - `close button asks when the editor has unsaved changes`: open the editor, type, click "Close", expect the confirm dialog text and that the title bar buttons are still visible, then cancel.
  - `Ctrl+K opens the palette with the hidden menu` (Task 5 step 3; mark it `test.fixme` with a comment if the harness cannot send accelerators).
- [ ] **Step 2: Run** `pnpm test:e2e`. Expected: all pass on both backends (apart from a `fixme`).
- [ ] **Step 3: Docs.**
  - **CLAUDE.md:**
    - Window bullet: frameless; traffic lights on Mac; the state events.
    - Commands bullet: the `…` menu and the shared model in `shared/menuModel.ts`.
    - Layout lines for the new files.
    - Security: `window:run`, an allowlisted action enum, with dev actions refused when packaged.
    - Known gaps: drag, edge resize and double-click maximize on real window managers; Mac traffic lights never built; Edit ▸ Paste by a person; and the accelerator result from Task 5.
  - **CHANGELOG:** an Unreleased entry.
- [ ] **Step 4: Run** `pnpm typecheck && pnpm test && pnpm build:release`. Expected: exit 0.
- [ ] **Step 5: Commit** `[global-ui] Docs: e2e for the custom frame, CLAUDE.md and changelog`.
