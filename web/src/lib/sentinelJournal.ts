import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Hex } from "viem";
import { json, type Entry } from "./sentinel.ts";

export const journalPath = () => resolve(/* turbopackIgnore: true */ process.env.SENTINEL_DB ?? ".sentinel/decisions.sqlite");
export class Journal {
  db: DatabaseSync;
  constructor(path = journalPath()) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS decisions (
        id INTEGER PRIMARY KEY, scope TEXT NOT NULL, fingerprint TEXT NOT NULL,
        payload TEXT NOT NULL, raw TEXT, UNIQUE(scope,fingerprint)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_pending ON decisions(scope) WHERE raw IS NOT NULL;`);
  }
  save(scope: string, fingerprint: string, entry: Entry, raw: Hex | null = null) {
    const result = this.db.prepare("INSERT OR IGNORE INTO decisions(scope,fingerprint,payload,raw) VALUES(?,?,?,?)")
      .run(scope, fingerprint, json(entry), raw);
    return Number(result.changes) === 1;
  }
  lookup(scope: string, fingerprint: string): Entry | undefined {
    const row = this.db.prepare("SELECT payload FROM decisions WHERE scope=? AND fingerprint=?")
      .get(scope, fingerprint) as { payload: string } | undefined;
    return row ? JSON.parse(row.payload) : undefined;
  }
  pending(scope: string) {
    return this.db.prepare("SELECT id, payload, raw FROM decisions WHERE scope=? AND raw IS NOT NULL").get(scope) as
      { id: number; payload: string; raw: Hex } | undefined;
  }
  finish(id: number, entry: Entry) {
    this.db.prepare("UPDATE decisions SET payload=?, raw=NULL WHERE id=? AND raw IS NOT NULL").run(json(entry), id);
  }
}
