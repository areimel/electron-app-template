// The SQLite backend: one database, `userData/<packageName>.db`, opened lazily and once (Node's built-in node:sqlite).
// Collections are tables (sql/tables), settings are rows. Pure parts live in sql/; this file adds electron paths and logging.
import { app } from "electron";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { brand } from "../../../shared/brand";
import { log } from "../../features/logger";
import type { StoreBackend } from "../backend";
import { moveAsideNewer, openStore } from "../sql/dbOpen";
import { clearSettingsRows, readSettingsRows, writeSettingsRows } from "../sql/settingsRows";
import { createSqlIo } from "../sql/sqlIo";
import { TABLE_DEFS } from "../sql/tables";
import type { CollectionName } from "../../../shared/collections";

export function createSqliteBackend(): StoreBackend {
  let state: { db: DatabaseSync; newer: boolean } | null = null;
  let closed = false;   // set by close() (shutdown): nothing reopens the file afterwards

  const dbPath = (): string => join(app.getPath("userData"), `${brand.packageName}.db`);

  function open(): { db: DatabaseSync; newer: boolean } {
    if (closed) throw new Error("The database is closed");
    if (state === null) {
      state = openStore(dbPath(), { now: () => Date.now(), warn: (m) => log.warn("db", m) });
      if (state.newer) log.warn("db", "The database was saved by a newer version of the app and is open read-only.");
    }
    return state;
  }

  const db = (): DatabaseSync => open().db;
  const dbNewer = (): boolean => open().newer;

  function closeDb(): void {
    if (state === null) return;
    const old = state.db;
    state = null;
    try { old.close(); } catch { /* already closed */ }
  }

  return {
    ioFor(spec) {
      const def = TABLE_DEFS[spec.name as CollectionName];
      if (def === undefined) throw new Error(`No table for the ${spec.name} collection`);
      return createSqlIo({ db, def, version: spec.version, newer: dbNewer });
    },
    settings: {
      read: () => (dbNewer() ? undefined : readSettingsRows(db())),
      write: (envelope) => writeSettingsRows(db(), envelope.values, envelope.version),
      quarantine: () => { /* the rows are replaced as a whole, so nothing is overwritten piecemeal */ },
      clear: () => { if (!dbNewer()) clearSettingsRows(db()); },
    },
    isNewer: () => dbNewer(),
    resetNewer() {
      const wasDbNewer = dbNewer();
      if (wasDbNewer) {
        closeDb();
        moveAsideNewer(dbPath(), Date.now());   // with its -wal and -shm files
      }
      open();                                   // a fresh database when the old one was moved aside
    },
    close() {
      closed = true;
      closeDb();
    },
  };
}
