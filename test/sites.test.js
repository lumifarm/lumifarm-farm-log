import { env } from "cloudflare:workers";
import { describe, it, expect, beforeEach } from "vitest";
import { TABLES } from "../src/lib/dump.js";
import { seedMembers, seedLists, call, weeding } from "./helpers.js";

beforeEach(async () => {
  await seedMembers();
  await seedLists();
});

describe("sites (場域)", () => {
  it("ships with 樸爪農園 as the first site", async () => {
    const boot = (await call("/api/bootstrap")).data;
    expect(boot.sites.map((s) => [s.id, s.name])).toEqual([["site_puzhua", "樸爪農園"]]);
  });

  it("sites can be added like other lists", async () => {
    const r = await call("/api/lists/sites", { method: "POST", body: { name: "社區菜園" } });
    expect(r.status).toBe(201);
    expect(r.data.id).toMatch(/^site_/);
  });

  it("sites are not a choice for custom ref fields", async () => {
    const r = await call("/api/record-types", { method: "POST", body: {
      key: "t_site", name: "x", icon: "", plot_mode: "none", sort: 1,
      fields: [{ id: "f_custom_1", label: "場域", type: "ref", ref: "sites" }],
    } });
    expect(r.status).toBe(400);
  });

  it("a record may carry a site, or none", async () => {
    const withSite = await call("/api/records", { method: "POST", body: weeding({ site_id: "site_puzhua" }) });
    expect(withSite.status).toBe(201);
    expect(withSite.data.site_id).toBe("site_puzhua");
    const without = await call("/api/records", { method: "POST", body: weeding() });
    expect(without.data.site_id).toBeNull();
    const changed = await call(`/api/records/${without.data.id}`, { method: "PUT", body: weeding({ site_id: "site_puzhua", updated_at: without.data.updated_at }) });
    expect(changed.data.site_id).toBe("site_puzhua");
  });

  it("rejects an unknown site", async () => {
    const r = await call("/api/records", { method: "POST", body: weeding({ site_id: "site_nope" }) });
    expect(r.status).toBe(400);
  });

  it("filters records and stats by site", async () => {
    await call("/api/records", { method: "POST", body: weeding({ date: "2026-10-02", site_id: "site_puzhua" }) });
    await call("/api/records", { method: "POST", body: weeding({ date: "2026-10-01" }) });
    const range = "from=2026-10-01&to=2026-10-31";
    const list = (await call(`/api/records?${range}&site=site_puzhua`)).data.records;
    expect(list.map((r) => r.site_id)).toEqual(["site_puzhua"]);
    const hours = (await call(`/api/stats/person-hours?${range}&site=site_puzhua`)).data;
    expect(hours.reduce((n, r) => n + r.hours, 0)).toBe(4);
  });

  it("CSV export has a 場域 column", async () => {
    await call("/api/records", { method: "POST", body: weeding({ date: "2026-09-01", site_id: "site_puzhua" }) });
    const csv = (await call("/api/export/csv?type=rt_weeding&from=2026-09-01&to=2026-09-01")).data;
    const [head, row] = csv.slice(1).split("\r\n");
    expect(head.split(",")[7]).toBe("場域");
    expect(row.split(",")[7]).toBe("樸爪農園");
  });

  it("backups include the sites table", async () => {
    expect(TABLES).toContain("sites");
    const full = (await call("/api/export/full")).data;
    expect(full.tables.sites.length).toBeGreaterThan(0);
  });
});
