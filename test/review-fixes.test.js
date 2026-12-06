import { env } from "cloudflare:workers";
import { describe, it, expect, beforeEach } from "vitest";
import { handleApi } from "../src/api/router.js";
import { json } from "../src/lib/http.js";
import { numericPoints } from "../src/lib/stats.js";
import { averageByDate } from "../public/js/lib/aggregate.js";
import { seedMembers, seedLists, call, weeding, asA } from "./helpers.js";

beforeEach(async () => {
  await seedMembers();
  await seedLists();
});

const customType = (overrides = {}) => ({
  key: `t_${Math.random().toString(36).slice(2, 8)}`, name: "觀察", icon: "📝", plot_mode: "multi", sort: 90,
  fields: [{ id: "f_custom_1", label: "溫度", type: "number", unit: "°C" }], ...overrides,
});

describe("plots: record-level choice is stored apart from plots referenced in data", () => {
  it("rejects plot_mode other than none when fields reference plots", async () => {
    const r = await call("/api/record-types", { method: "POST", body: customType({
      fields: [{ id: "f_custom_1", label: "樣本", type: "group", fields: [{ id: "f_custom_2", label: "區塊", type: "ref", ref: "plots" }] }],
    }) });
    expect(r.status).toBe(400);
  });

  it("multi record keeps only the chosen plots as plot_ids", async () => {
    const t = (await call("/api/record-types", { method: "POST", body: customType() })).data;
    const rec = (await call("/api/records", { method: "POST", body: { ...weeding(), type_id: t.id, plot_ids: ["plot_w"], data: {} } })).data;
    expect(rec.plot_ids).toEqual(["plot_w"]);
    const again = await call(`/api/records/${rec.id}`, { method: "PUT", body: { ...weeding(), type_id: t.id, plot_ids: ["plot_e"], data: {}, updated_at: rec.updated_at } });
    expect(again.status).toBe(200);
    expect(again.data.plot_ids).toEqual(["plot_e"]);
    expect(again.data.all_plot_ids).toEqual(["plot_e"]);
  });

  it("forbids changing plot_mode of a type that has records", async () => {
    const t = (await call("/api/record-types", { method: "POST", body: customType() })).data;
    await call("/api/records", { method: "POST", body: { ...weeding(), type_id: t.id, data: {} } });
    const r = await call(`/api/record-types/${t.id}`, { method: "PUT", body: { ...t, plot_mode: "single" } });
    expect(r.status).toBe(400);
    const ok = await call(`/api/record-types/${t.id}`, { method: "PUT", body: { ...t, name: "觀察紀錄" } });
    expect(ok.status).toBe(200);
  });
});

describe("numericPoints with custom field ids", () => {
  const fields = [{ id: "f_custom_1", label: "樣本", type: "group", fields: [
    { id: "f_custom_2", label: "區塊", type: "ref", ref: "plots" },
    { id: "f_custom_3", label: "作物", type: "ref", ref: "crops" },
    { id: "f_custom_4", label: "pH", type: "number", unit: "pH" },
  ] }];
  it("finds plot and crop refs by type definition", () => {
    const r = { id: "r1", date: "2026-12-01", all_plot_ids: ["p1", "p2"], data: { f_custom_1: [
      { _row: "row_1", f_custom_2: "p1", f_custom_3: "c1", f_custom_4: { value: 6, unit: "pH" } },
      { _row: "row_2", f_custom_2: "p2", f_custom_4: { value: 5, unit: "pH" } },
    ] } };
    const pts = numericPoints([r], "f_custom_1.f_custom_4", fields);
    expect(pts.map((p) => [p.plot_id, p.crop_id, p.value])).toEqual([["p1", "c1", 6], ["p2", null, 5]]);
  });
});

describe("averageByDate", () => {
  it("keeps every key and averages same-day duplicates", () => {
    const pts = [
      { date: "2026-12-01", value: 6, plot_id: "a" }, { date: "2026-12-01", value: 5, plot_id: "b" },
      { date: "2026-12-01", value: 7, plot_id: "a" }, { date: "2026-12-05", value: 4, plot_id: "b" },
    ];
    const { dates, series } = averageByDate(pts, (p) => p.plot_id);
    expect(dates).toEqual(["2026-12-01", "2026-12-05"]);
    expect(series.get("a")).toEqual([6.5, null]);
    expect(series.get("b")).toEqual([5, 4]);
  });
});

describe("CSRF and content type", () => {
  const post = (headers, body = JSON.stringify(weeding())) =>
    handleApi(new Request("https://log.lumifarm.org/api/records", { method: "POST", headers: { "Cf-Access-Jwt-Assertion": "x", ...headers }, body }), env, asA);

  it("rejects cross-site POST", async () => {
    expect((await post({ "content-type": "application/json", "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await post({ "content-type": "application/json", Origin: "https://evil.example" })).status).toBe(403);
  });

  it("rejects text/plain JSON body", async () => {
    expect((await post({ "content-type": "text/plain" })).status).toBe(415);
  });

  it("accepts same-origin POST", async () => {
    expect((await post({ "content-type": "application/json", "Sec-Fetch-Site": "same-origin", Origin: "https://log.lumifarm.org" })).status).toBe(201);
  });
});

describe("hardening", () => {
  it("malformed percent-encoding is 404, not 500", async () => {
    expect((await call("/api/photos/%E0%A4%A")).status).toBe(404);
  });

  it("json responses carry nosniff", () => {
    expect(json({}).headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("backup reports files it could not fetch", () => {
  it("collects failed CSV and photo names instead of skipping silently", async () => {
    const { backupEntries } = await import("../public/js/views/backup.js");
    const dump = { tables: {
      record_types: [{ id: "rt_a", key: "a" }, { id: "rt_b", key: "b" }],
      photos: [{ id: "ph_1", record_id: "rec_1" }, { id: "ph_2", record_id: "rec_1" }],
    } };
    const fakeFetch = async (url) => {
      if (url.includes("rt_b")) return new Response("no", { status: 500 });
      if (url.includes("ph_2")) throw new TypeError("network down");
      return new Response("ok");
    };
    const failed = [];
    const names = [];
    for await (const e of backupEntries(dump, () => {}, failed, fakeFetch)) names.push(e.name);
    expect(names).toEqual(["data.json", "csv/a.csv", "photos/rec_1/ph_1.jpg"]);
    expect(failed).toEqual(["csv/b.csv", "photos/rec_1/ph_2.jpg"]);
  });
});
