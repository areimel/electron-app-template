# Keep-on-top pin button: design

## Context
The custom frame is done and in review (PR #2, branch `feat/ui-updates`). The owner checked by hand that edge resize works on their desktop (Ubuntu GNOME, Wayland). They now want:
1. That result recorded in CLAUDE.md's Known gaps and in the PR description.
2. A **pin button** just left of minimize/maximize/close that toggles "keep on top", so the window stays above other apps.

**Platform facts (researched):** `BrowserWindow.setAlwaysOnTop` works on Windows, macOS and Linux X11. Since Electron 38.2, Electron runs natively on Wayland by default, and Wayland gives apps no way to raise themselves above others (GNOME bug 707079; Mozilla gave up on the same for its picture-in-picture window). On the owner's GNOME Wayland desktop it would do nothing. It does work under X11 mode (`--ozone-platform=x11`, through XWayland), at the cost of native Wayland (possible blur with fractional scaling).

**Owner's decision:** an X11 opt-in. Native Wayland stays the default. On Wayland the pin is disabled, with a tooltip that explains why and how to get it. A Linux-only Settings switch, "Use X11 (needed for keep on top)", takes effect on the next launch.

## Design
**Approach:** keep-on-top is an ordinary setting, applied by main. The X11 choice must be known before `app.whenReady()`, which is before the store opens (with SQLite, settings live in the database), so it lives in a small JSON file of its own, like `window-state.json`. *(Rejected: opening the store before ready, which would change startup error handling; and forcing X11 for everyone, which the owner turned down.)*

### 1. Keep-on-top setting (`shared/settings.ts`, `electron/window.ts`)
- Add `keepOnTop: boolean` to `Settings`, default `false`, healed like `closeToTray`. No version bump, since a new key with a default needs none.
- `window.ts`: `w.setAlwaysOnTop(s.keepOnTop)` at creation and in the existing `onSettingsChanged` listener. The pinned state is remembered between launches. *(My call.)*
- `WindowFrameState` gains `canKeepOnTop: boolean`, filled by `windowFrameState()`.

### 2. Display-server detection (`electron/features/displayServerCore.ts`, pure, tested)
```ts
export type DisplayServer = "wayland" | "x11" | "other";
export function displayServer(i: { platform: NodeJS.Platform; env: Record<string, string | undefined>; ozone: string }): DisplayServer;
```
- Not Linux: `other`.
- On Linux:
  - `ozone === "x11"` gives `x11`.
  - `ozone === "wayland"` gives `wayland`.
  - Otherwise, a set `WAYLAND_DISPLAY` or `XDG_SESSION_TYPE === "wayland"` gives `wayland` (Electron's auto default); anything else gives `x11`.
- `ozone` comes from `app.commandLine.getSwitchValue("ozone-platform")`, read after the launch option below is applied.
- `canKeepOnTop = displayServer(...) !== "wayland"`.

### 3. X11 launch option (`electron/features/launchOptions.ts` + `launchOptionsShape.ts`, pure heal, tested)
- **File:** `launch-options.json` in `userData`, `{ version: 1, linuxX11: boolean }`. It is always JSON, whatever the store backend. A bad file reads as defaults (`linuxX11: false`) and is overwritten on the next save, like `window-state.json`. Written atomically through `store/jsonStore.ts`.
- **`main.ts`:** before `whenReady`, on Linux, `if (readLaunchOptions().linuxX11) app.commandLine.appendSwitch("ozone-platform", "x11")`. `app.getPath("userData")` works before ready.
- **IPC** (`shared/ipc/app.ts`, `electron/ipc/app.ts`):
  - `app:get-launch-options`: `invoke<[], LaunchOptions & { displayServer: DisplayServer }>`.
  - `app:set-launch-options`: `invoke<[LaunchOptions], void>`, validated with `v.args(v.object({ linuxX11: v.bool }))`. Reading and writing go through `readJson`/`writeJson` (`store/jsonStore.ts`), the same way `windowState.ts` does it.
  - Neither takes a path; both are allowlisted and boolean only.

### 4. Pin button (`renderer/shell/PinButton.tsx`) and command
- **Placement:** left of the window controls. Off Mac it is the first button in the window-controls group, after the divider, with the same 46 × `--titlebar-h` `titlebar-winctl` style. On Mac (where there are no custom controls) it is the last title-bar action button. Hidden in fullscreen.
- **Button:**
  - icon `pin` (already in `Icon.tsx`);
  - `aria-label="Keep on top"`, `aria-pressed={keepOnTop}`;
  - while pinned, it uses the `--selected` background with `--accent-text`, like `.icon-btn.is-active`.
- **Click:** `useSetting("keepOnTop")` setter. That reuses the settings path, so no new channel is needed.
- **When `!canKeepOnTop`:** the button is disabled, with the tooltip "Keep on top isn't available on Wayland. Turn on X11 in Settings, or press Alt+Space and choose Always on top."
- **Command:** add `{ id: "shell.keepOnTop", label: "Keep on top", group: "View" }` to `SHELL_COMMANDS`. That puts it in the `…` menu's View group and in the palette. Its handler toggles the setting, and it is registered only when `canKeepOnTop`. No shortcut. *(My call.)*

### 5. Settings (`renderer/settings/SettingsScreen.tsx`)
- A Linux-only switch next to "Close to tray": "Use X11 (needed for keep on top)", with the hint "Applies the next time the app starts. Native Wayland is sharper on scaled displays."
- It reads and writes through `app:get-launch-options` / `app:set-launch-options`. It is shown only when `window.app.platform === "linux"`.

### 6. Docs, Known gaps, PR
- **CLAUDE.md:**
  - Known gaps: edge resize was checked by hand on GNOME Wayland and works. Drag, double-click maximize, Ctrl+K/F11 and Edit ▸ Paste are still unchecked. Keep on top on Wayland needs X11 mode, and X11 mode itself hasn't been checked by a person.
  - The Window and Stored data sections: the `keepOnTop` setting and `launch-options.json`.
  - Security model: the two `app:` channels.
- **CHANGELOG:** the Unreleased entry.
- Commit the spec as `docs/superpowers/specs/2026-12-16-keep-on-top-design.md`.
- Update PR #2's body with `gh pr edit 2 --body-file …`: the resize result and the pin feature.

## Commit checkpoints (tag `[global-ui]`, each passes `pnpm typecheck && pnpm test`)
1. `Docs:` record the resize check in Known gaps, plus the keep-on-top spec. Then update the PR body.
2. `Main:` `keepOnTop` setting applied with `setAlwaysOnTop`; `displayServer` (tested); `canKeepOnTop` in the frame state.
3. `Shell:` pin button and `shell.keepOnTop` command.
4. `Main:` X11 launch option (file, startup switch, IPC, tests) and the Settings switch.
5. `Docs:` e2e (pin toggles `aria-pressed`; under Xvfb/Xephyr, which is X11, `canKeepOnTop` is true), CLAUDE.md, CHANGELOG, and the PR body.

I'll implement this myself, since the steps depend on each other in sequence; no subagent team.

## Verification
- `pnpm typecheck && pnpm test && pnpm theme:check` (exit status checked).
- Build, then capture the title bar with the pin off and on (Blueprint light, Gruvbox dark).
- `--eval 'window.app.invoke("window:get-state")'`: `canKeepOnTop: true` in the nested X11 display.
- `pnpm test:e2e` (both backends) and `pnpm build:release`.
- **Owner checks on their desktop:**
  1. With Wayland, the pin is disabled and shows the tooltip.
  2. Turn on the X11 switch, restart, pin the window and check it stays above another window.
  3. While in X11 mode, check that resize and drag still work.
