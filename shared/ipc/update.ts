import { event, invoke } from "./define";

/**
 * Where the updater is. `idle` with a null `release` and a `checkedAt` means "up to date".
 * A failure does not get a phase of its own: `error` is set and the phase falls back to the last one
 * that still makes sense (`available` after a failed download or install, `idle` after a failed check).
 */
export type UpdatePhase = "idle" | "checking" | "available" | "downloading" | "verifying" | "ready" | "installing" | "installed";

/** The newer release main found. `notes` is plain text (the page never renders it as HTML or Markdown). */
export interface UpdateRelease { version: string; notes: string; publishedAt: number | null; size: number | null }

/**
 * How this build can take the update: `auto` downloads and installs here, `command` shows the terminal
 * command, `page` opens the releases page. `methodReason` says why it is not `auto` (null when it is).
 */
export type UpdateMethod = "auto" | "command" | "page";

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  release: UpdateRelease | null;      // null: no newer release known
  skipped: boolean;                   // the user chose "Skip this version" for `release`
  progress: { received: number; total: number | null } | null;   // while downloading
  error: string | null;               // a fixed, safe sentence; cleared by the next action
  checkedAt: number | null;           // ms; the last check that got an answer
  method: UpdateMethod;
  methodReason: string | null;
  installCommand: string;             // brand.installCommand, shown as the fallback in every method
}

// No channel takes an argument: the release, its URLs and the file all live in main.
export const updateIpc = {
  "update:state": invoke<[], UpdateState>(),
  "update:check": invoke<[], UpdateState>(),      // a check the user asked for; ignores the once-a-day rule
  "update:download": invoke<[], void>(),          // download and verify; progress arrives in update:changed
  "update:cancel": invoke<[], void>(),            // stop a running download
  "update:install": invoke<[], void>(),           // install the verified file (system password prompt)
  "update:restart": invoke<[], void>(),           // quit through the close guard and start the new version
  "update:skip": invoke<[], void>(),              // remember the current release as skipped
  "update:changed": event<UpdateState>(),
} as const;
