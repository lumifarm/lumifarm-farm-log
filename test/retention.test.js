import { describe, it, expect } from "vitest";
import { keysToDelete } from "../worker-backup/src/retention.js";

describe("keysToDelete", () => {
  it("removes only daily older than 30 days", () => {
    const keys = ["backups/daily/2026-11-05.json", "backups/daily/2026-11-06.json", "backups/daily/2026-11-07.json", "backups/daily/2026-12-06.json"];
    expect(keysToDelete(keys, "2026-12-06")).toEqual(["backups/daily/2026-11-05.json"]);
  });

  it("never touches monthly or malformed keys", () => {
    const keys = ["backups/monthly/2020-01.json", "backups/daily/notes.txt", "backups/daily/2020-1-1.json", "photos/x.jpg"];
    expect(keysToDelete(keys, "2026-12-06")).toEqual([]);
  });
});
