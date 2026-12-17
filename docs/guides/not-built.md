# Not built

These are outlines of what each missing feature takes, written from reading this codebase and general knowledge of Electron. None of it has been built or tested here. Treat each as a starting point to check, not as instructions.

## Auto-update beyond the `.deb` updater

An updater is built for one case: a Linux `.deb` install that checks GitHub Releases, downloads the file, verifies its sha256 and installs it through `pkexec` and `apt-get` (`updates.md`). What is not built:

- **The `electron-updater` route.** It would give differential downloads and a feed other than GitHub's API, at the cost of a `publish` entry in `electron-builder.yml`, update metadata files (`latest-linux.yml` and the like) in every release, and a restart prompt that goes through the shell. Gotcha: Linux support depends on the package format (check which targets your `electron-updater` version can update before choosing it over the built `.deb` route).
- **Windows and macOS.** They only get the releases page. In-app installing there needs signed builds (macOS requires them; Windows is far smoother with them) and a different install step per system; see Code signing below.
- **Signing.** The only integrity check is the sha256 from the `SHA256SUMS` of the same release, which catches a damaged download but not a compromised release. A signature (a signed apt repository, a detached signature checked against a key built into the app) is the next step.
- **Delta updates, staged roll-outs and a pre-release channel.** The app always downloads the whole file and ignores pre-releases.

Also decide, in any design, what happens to the close guard when an update restarts the app: the built updater restarts through the guard, so unsaved work still asks first.

## Multiple windows

Widget windows exist (see `add-a-widget.md`): `electron/features/widgets.ts` keeps a registry of windows, `handle()` finds the caller with `callerOf` (the main window or a registered widget window) and checks the channel's audience, `emit()` reaches the main window and, for a flagged event, every widget, `emitTo()` reaches one window, and `window.ts` lets `showWindow()` open the main window again. What is still built for one main window: `window.ts` keeps a single `win` and `getWindow()` returns it, window state, the close guard and `app:ready` are single values, the dialog parents (`files.ts`, `dataTransfer.ts`) and the system menu context assume it, and widgets are a fixed set of kinds, one window each. Several main windows would mean a registry of them, the caller check and `emit` working per window (an event now goes to "the main window"), a guard and saved bounds per window, `app:ready` and the deep-link queue per window, and the single-instance rule deciding which window a deep link goes to. Gotcha: every module that calls `getWindow()` (timer notifications, dialogs, `data:changed` pushes, the tray) must say which window it means.

## Translations (i18n)

All copy is English, written inline. Moving it out means a message catalogue per language, a lookup in the page (a library such as i18next or a small `t()` of your own) and a language setting in `shared/settings.ts`. Gotcha: some strings live in main (native menu labels from `shared/commands.ts`, dialog titles, tray, notifications, error messages from `handle`), so main needs the catalogue too, and the menu must rebuild when the language changes. Helpers that build words or units (`renderer/utils/format.ts`, `renderer/apps/news/relativeTime.ts`) will need the locale too.

## PostgreSQL and other server databases

SQLite is built, as a second store backend beside JSON (one constant in `electron/store/config.ts`; see `choose-a-data-source.md`). A server database is not. `docs/guides/choose-a-data-source.md` has the outline: why it is not built (the store is synchronous, and main's network rule allows only the configured hosts), the two designs (an async collection API, or a synchronous cache with asynchronous write-behind), how connections and credentials stay in main, and where it plugs in (the `StoreBackend` interface in `electron/store/backend.ts`).

## Code signing

An unsigned app triggers warnings (Windows SmartScreen, macOS Gatekeeper, which blocks unsigned downloads outright on current macOS). Signing needs a certificate: an Apple Developer ID plus notarisation for macOS, a code-signing certificate for Windows. electron-builder reads them from environment variables (for example `CSC_LINK` and `CSC_KEY_PASSWORD`) and has `mac` notarisation settings. Gotcha: keep certificates and passwords in CI secrets, never in the repository, and sign on the matching platform (a Mac build can only be made and notarised on a Mac or a macOS CI runner). Linux `.deb` files are normally not signed individually; apt repositories are signed instead.
