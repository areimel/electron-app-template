# Changelog

## Unreleased
- Update notices: the app checks GitHub for a newer release at start and once a day, shows a chip in the title bar and a dialog with the release notes, and says so once in a notification. Settings > About has a status line, "Check for updates" and a switch for the automatic check; Ctrl+Shift+U checks from anywhere; "Skip this version" quiets one release
- On a Linux `.deb` install the dialog can download the new `.deb`, check its checksum, install it after a system password prompt and restart the app; Windows and macOS open the releases page, other Linux builds show the install command to copy
- New guide `docs/guides/updates.md`: pointing the updater at your own releases, trying it with `APP_UPDATE_FEED`, and removing it
- Desktop widgets: small frameless windows outside the main window, turned on in Settings > Widgets. Five come with the template: Clock, Timer, System meters, Tasks and News headlines. Each keeps its position, can sit above or below other windows, be locked in place, and be made see-through; a right-click or the `…` button opens its menu
- Widgets keep running when the main window is closed; the tray and the command "Hide or show widgets" (Ctrl+Shift+D) put them away and bring them back
- Widgets need X11 for position, layers, all workspaces and opacity: on Wayland Settings shows those options disabled with the reason (the "Use X11" switch is in Behaviour)
- A widget can call only the channels declared for it, and only the collections its spec lists; the main window and widget windows are told apart on every call
- The Timer, System meters, Tasks and News sheets share their logic with their widgets; News fetches once for every window that asks
- New guide `docs/guides/add-a-widget.md`; `node scripts/capture.mjs --widget <id>` screenshots a widget window
- Custom window frame: off Mac the OS title bar is gone and the page draws its own, with minimize, maximize and close buttons and a `…` menu (File, Edit, View, Go, Window, Help; F10 opens it). The native menu is built from the same model and stays hidden, so its shortcuts still work
- Keep on top: a pin button left of the window controls (Ctrl+Shift+T). On Linux it needs X11: Settings > Behaviour has a "Use X11" switch, since Wayland does not let an app stay on top
- `pnpm dev` uses the next free port when 5173 is taken, so several projects can run at once
- Saved data can live in one SQLite database instead of JSON files; the switch is one constant in the store config, and existing JSON data is imported on the first launch. JSON stays the default
- Five themes: Gruvbox and Kojima are new. Each theme has a soft and a hard contrast, and its own choice for light and for dark
- Header Appearance menu, and Settings > Appearance rebuilt around the per-mode themes
- Styleguide: a dev-only catalogue of every token and common component, in light and dark; left out of release builds
- New common components: Popover, FormDialog, Card, Badge, TagInput, Readout, BarList and Ledger, among others
- Fixes: the page no longer flashes the wrong theme before the saved settings load; a data import that fails part way is undone; bookkeeping updates keep the record's updated time
- Testing: an end-to-end suite on the built app (`pnpm test:e2e`) and a screenshot command (`scripts/capture.mjs`) that runs in a nested display

## 0.1.0 - 2026-11-17
- First release of the template: a home menu (sheet index) linking to eight demo apps: Notes, Tasks, Editor, Clipboard, Timer, System info, News and Player
- Settings with three themes (Blueprint, Graphite, Kraft), light, dark or system mode, and an accent colour override
- Saved data in JSON files, with export, import and reset in Settings
- Native menu, command palette and shortcut help generated from one command table
- Tray icon, notifications, close to tray, deep links and a single-instance lock
- Typed IPC between the page and the main process, with every argument checked
