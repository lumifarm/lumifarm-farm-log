import { describe, it, expect, beforeEach } from "vitest";
import { seedMembers, seedLists, call, weeding, harvest } from "./helpers.js";
import { env } from "cloudflare:workers";

beforeEach(async () => {
  await seedMembers();
  await seedLists();
  await env.DB.prepare("DELETE FROM records").run();
});

describe("stats and export API", () => {
  it("person-hours endpoint honours members_only", async () => {
    await call("/api/records", { method: "POST", body: weeding({ helper_count: 6 }) });
    const all = await call("/api/stats/person-hours?from=2026-12-01&to=2026-12-31");
    expect(all.data).toEqual([{ month: "2026-12", type_id: "rt_weeding", hours: 16 }]);
    const mem = await call("/api/stats/person-hours?from=2026-12-01&to=2026-12-31&members_only=1");
    expect(mem.data[0].hours).toBe(4);
  });

  it("series endpoint returns group points", async () => {
    await call("/api/records", { method: "POST", body: harvest() });
    const r = await call("/api/stats/series?type=rt_harvest&path=f_items.f_weight");
    expect(r.data.points.map((p) => p.value)).toEqual([2.3, 1.1]);
    expect((await call("/api/stats/series?type=rt_harvest&path=f_nope")).status).toBe(400);
  });

  it("maintenance-due endpoint", async () => {
    await call("/api/records", { method: "POST", body: { ...weeding(), type_id: "rt_maintenance", plot_ids: [], data: { f_machine: "mach_mower", f_next_date: "2000-01-01" } } });
    const r = await call("/api/stats/maintenance-due");
    expect(r.data).toEqual([{ machine_id: "mach_mower", next_date: "2000-01-01", status: "overdue" }]);
  });

  it("csv endpoint returns csv with filename", async () => {
    await call("/api/records", { method: "POST", body: harvest() });
    const r = await call("/api/export/csv?type=rt_harvest&from=2026-12-01&to=2026-12-31");
    expect(r.status).toBe(200);
    expect(r.res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(r.res.headers.get("content-disposition")).toContain("harvest_2026-12-01_2026-12-31.csv");
    expect(r.data.split("\r\n")).toHaveLength(4);
  });

  it("export full contains all 12 tables", async () => {
    await call("/api/records", { method: "POST", body: weeding() });
    const r = await call("/api/export/full");
    expect(Object.keys(r.data.tables).sort()).toEqual(["crops", "machines", "materials", "members", "photos", "plots", "record_members", "record_plots", "record_revisions", "record_types", "records", "sites"]);
    expect(r.data.tables.records).toHaveLength(1);
    expect(r.data.exported_at).toMatch(/Z$/);
  });
});
