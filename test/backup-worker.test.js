import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import { runBackup } from "../worker-backup/src/index.js";

describe("runBackup", () => {
  it("writes daily file", async () => {
    await runBackup(env, new Date("2026-12-06T03:00:00Z"));
    const obj = await env.PHOTOS.get("backups/daily/2026-12-06.json");
    expect(obj).not.toBeNull();
    const data = await obj.json();
    expect(Object.keys(data.tables)).toContain("records");
    expect(await env.PHOTOS.head("backups/monthly/2026-12.json")).toBeNull();
  });

  it("writes monthly file on the 1st (Taipei)", async () => {
    await runBackup(env, new Date("2026-11-30T16:30:00Z"));
    expect(await env.PHOTOS.head("backups/daily/2026-12-01.json")).not.toBeNull();
    expect(await env.PHOTOS.head("backups/monthly/2026-12.json")).not.toBeNull();
  });

  it("deletes expired daily backups", async () => {
    await env.PHOTOS.put("backups/daily/2026-01-01.json", "{}");
    await env.PHOTOS.put("backups/monthly/2026-01.json", "{}");
    await runBackup(env, new Date("2026-12-06T03:00:00Z"));
    expect(await env.PHOTOS.head("backups/daily/2026-01-01.json")).toBeNull();
    expect(await env.PHOTOS.head("backups/monthly/2026-01.json")).not.toBeNull();
  });
});
