import { env } from "cloudflare:workers";
import { describe, it, expect } from "vitest";
import { newId } from "../src/lib/ids.js";
import { HttpError, json, errorResponse } from "../src/lib/http.js";

describe("schema", () => {
  it("creates all tables", async () => {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
    const names = results.map((r) => r.name).filter((n) => !/^(_cf|sqlite_|d1_)/.test(n));
    expect(names).toEqual(["crops", "machines", "materials", "members", "photos", "plots", "record_members", "record_plots", "record_revisions", "record_types", "records", "sites"]);
  });

  it("rejects duration over 24h", async () => {
    await env.DB.prepare("INSERT INTO record_types (id,key,name,plot_mode,updated_at) VALUES ('t','t','t','none','x')").run();
    const ins = (id, min) =>
      env.DB.prepare("INSERT INTO records (id,type_id,date,duration_min,created_by,created_at,updated_by,updated_at) VALUES (?,'t','2026-12-06',?,'m','x','m','x')").bind(id, min).run();
    await ins("ok", 1440);
    await expect(ins("bad", 1441)).rejects.toThrow();
  });

});

describe("helpers", () => {
  it("newId has prefix and no dashes", () => {
    expect(newId("rec")).toMatch(/^rec_[0-9a-f]{32}$/);
  });

  it("errorResponse renders HttpError and hides other errors", async () => {
    const r1 = errorResponse(new HttpError(403, "forbidden", "沒有權限"));
    expect(r1.status).toBe(403);
    expect(await r1.json()).toEqual({ error: { code: "forbidden", message: "沒有權限" } });
    const r2 = errorResponse(new Error("boom"));
    expect(r2.status).toBe(500);
    expect((await r2.json()).error.code).toBe("internal_error");
  });

  it("json sets status and content type", async () => {
    const r = json({ a: 1 }, 201);
    expect(r.status).toBe(201);
    expect(r.headers.get("content-type")).toContain("application/json");
  });
});
