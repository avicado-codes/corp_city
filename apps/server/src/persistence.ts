// Storage seam. Each session is an append-only event log; everything else (state, memory,
// updates) is folded from it. Today that's one JSONL file per session. A database adapter
// (SQLite/Postgres: one `events` table keyed by run_id + seq) only has to implement EventStore.
import fs from "node:fs";
import type { AnyEvent } from "@corp/shared";

export interface EventStore {
  append(event: AnyEvent): void;
  readAll(): AnyEvent[];
  exists(): boolean;
  /** Resolves once every appended event is on disk. */
  flush(): Promise<void>;
}

/** Appends go through one ordered write stream, so the event loop never blocks on disk. */
export class JsonlEventStore implements EventStore {
  private out: fs.WriteStream | null = null;
  constructor(readonly file: string) {}
  append(event: AnyEvent) {
    this.out ??= fs.createWriteStream(this.file, { flags: "a" });
    this.out.write(JSON.stringify(event) + "\n");
  }
  flush(): Promise<void> {
    const out = this.out;
    if (!out || out.writableLength === 0) return Promise.resolve();
    return new Promise((resolve) => out.write("", () => resolve()));
  }
  readAll(): AnyEvent[] {
    if (!fs.existsSync(this.file)) return [];
    const out: AnyEvent[] = [];
    for (const line of fs.readFileSync(this.file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line) as AnyEvent);
      } catch {
        /* a torn final line after a crash */
      }
    }
    return out;
  }
  exists() {
    return fs.existsSync(this.file);
  }
}
