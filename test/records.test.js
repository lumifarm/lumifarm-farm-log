import { env } from "cloudflare:workers";
import { describe, it, expect, beforeEach } from "vitest";
import { seedMembers, seedLists, call, weeding, harvest, asB } from "./helpers.js";

beforeEach(async () => {
  await seedMembers();
  await seedLists();
  await env.DB.prepare("DELETE FROM records").run();
});

const create = (body) => call("/api/records", { method: "POST", body });

describe("create", () => {
  it("creates record and returns it", async () => {
    const r = await create(weeding());
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({
      type_id: "rt_weeding", date: "2026-12-06", start_time: "08:30", duration_min: 120, helper_count: 0,
      member_ids: ["m_a", "m_b"], plot_ids: ["plot_e"], data: { f_method: "人工" }, created_by: "m_a", updated_by: "m_a", photos: [],
    });
    expect(r.data.id).toMatch(/^rec_/);
    const got = await call(`/api/records/${r.data.id}`);
    expect(got.data).toEqual(r.data);
  });

  it("rejects duration not multiple of 15", async () => {
    expect((await create(weeding({ duration_min: 100 }))).status).toBe(400);
    expect((await create(weeding({ duration_min: 1455 }))).status).toBe(400);
  });

  it("accepts duration 0", async () => {
    expect((await create(weeding({ duration_min: 0 }))).status).toBe(201);
  });

  it("rejects bad date, start_time and helper_count", async () => {
    expect((await create(weeding({ date: "2026-13-01" }))).status).toBe(400);
    expect((await create(weeding({ start_time: "25:00" }))).status).toBe(400);
    expect((await create(weeding({ helper_count: -1 }))).status).toBe(400);
    expect((await create(weeding({ helper_count: 1.5 }))).status).toBe(400);
  });

  it("rejects empty or unknown member_ids", async () => {
    expect((await create(weeding({ member_ids: [] }))).status).toBe(400);
    expect((await create(weeding({ member_ids: ["m_zzz"] }))).status).toBe(400);
  });

  it("rejects plot_ids for plot_mode none", async () => {
    const r = await create({ ...weeding(), type_id: "rt_maintenance", plot_ids: ["plot_e"], data: { f_machine: "mach_mower" } });
    expect(r.status).toBe(400);
  });

  it("requires at least one plot for multi and rejects unknown plot", async () => {
    expect((await create(weeding({ plot_ids: [] }))).status).toBe(400);
    expect((await create(weeding({ plot_ids: ["plot_zzz"] }))).status).toBe(400);
  });

  it("rejects invalid data via field engine", async () => {
    const r = await create(weeding({ data: { f_method: "火燒" } }));
    expect(r.status).toBe(400);
    expect(r.data.error.code).toBe("invalid_data");
  });

  it("rejects inactive type", async () => {
    await env.DB.prepare("UPDATE record_types SET active = 0 WHERE id = 'rt_weeding'").run();
    expect((await create(weeding())).status).toBe(400);
    await env.DB.prepare("UPDATE record_types SET active = 1 WHERE id = 'rt_weeding'").run();
  });

  it("harvest rows populate record_plots", async () => {
    const r = await create(harvest());
    expect(r.status).toBe(201);
    expect(r.data.plot_ids).toEqual([]);
    expect(r.data.all_plot_ids).toEqual(["plot_e", "plot_w"]);
    expect(r.data.data.f_items[0].f_weight).toEqual({ value: 2.3, unit: "公斤" });
    for (const p of ["plot_e", "plot_w"]) {
      const list = await call(`/api/records?plot=${p}`);
      expect(list.data.records.map((x) => x.id)).toContain(r.data.id);
    }
  });
});

describe("list", () => {
  it("date filter is inclusive", async () => {
    await create(weeding({ date: "2026-11-30" }));
    const a = await create(weeding({ date: "2026-12-01" }));
    const b = await create(weeding({ date: "2026-12-31" }));
    await create(weeding({ date: "2027-01-01" }));
    const r = await call("/api/records?from=2026-12-01&to=2026-12-31");
    expect(r.data.records.map((x) => x.id).sort()).toEqual([a.data.id, b.data.id].sort());
  });

  it("filters by type and member", async () => {
    const w = await create(weeding({ member_ids: ["m_b"] }));
    await create(harvest());
    expect((await call("/api/records?type=rt_weeding")).data.records.map((x) => x.id)).toEqual([w.data.id]);
    expect((await call("/api/records?member=m_b")).data.records.map((x) => x.id)).toEqual([w.data.id]);
  });

  it("paginates with before cursor", async () => {
    const ids = [];
    for (let d = 1; d <= 5; d++) ids.push((await create(weeding({ date: `2026-12-0${d}` }))).data.id);
    const p1 = await call("/api/records?limit=2");
    expect(p1.data.records.map((x) => x.id)).toEqual([ids[4], ids[3]]);
    const p2 = await call(`/api/records?limit=2&before=${encodeURIComponent(p1.data.next)}`);
    expect(p2.data.records.map((x) => x.id)).toEqual([ids[2], ids[1]]);
    const p3 = await call(`/api/records?limit=2&before=${encodeURIComponent(p2.data.next)}`);
    expect(p3.data.records.map((x) => x.id)).toEqual([ids[0]]);
    expect(p3.data.next).toBeNull();
  });
});

describe("update and delete", () => {
  it("update writes revision with old snapshot", async () => {
    const c = await create(weeding());
    const u = await call(`/api/records/${c.data.id}`, { method: "PUT", body: { ...weeding({ duration_min: 60 }), updated_at: c.data.updated_at } }, asB);
    expect(u.status).toBe(200);
    expect(u.data.duration_min).toBe(60);
    expect(u.data.updated_by).toBe("m_b");
    expect(u.data.created_by).toBe("m_a");
    const revs = await call(`/api/records/${c.data.id}/revisions`);
    expect(revs.data).toHaveLength(1);
    expect(revs.data[0].changed_by).toBe("m_b");
    expect(revs.data[0].snapshot.duration_min).toBe(120);
  });

  it("rejects stale update with 409", async () => {
    const c = await create(weeding());
    await call(`/api/records/${c.data.id}`, { method: "PUT", body: { ...weeding({ notes: "第一次" }), updated_at: c.data.updated_at } });
    const stale = await call(`/api/records/${c.data.id}`, { method: "PUT", body: { ...weeding({ notes: "第二次" }), updated_at: c.data.updated_at } }, asB);
    expect(stale.status).toBe(409);
    expect(stale.data.error.code).toBe("conflict");
    expect((await call(`/api/records/${c.data.id}`)).data.notes).toBe("第一次");
  });

  it("cannot change type of a record", async () => {
    const c = await create(weeding());
    const u = await call(`/api/records/${c.data.id}`, { method: "PUT", body: { ...harvest(), updated_at: c.data.updated_at } });
    expect(u.status).toBe(400);
  });

  it("delete hides record from list but keeps revision", async () => {
    const c = await create(weeding());
    expect((await call(`/api/records/${c.data.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await call("/api/records")).data.records).toEqual([]);
    expect((await call(`/api/records/${c.data.id}`)).status).toBe(404);
    const revs = await call(`/api/records/${c.data.id}/revisions`);
    expect(revs.data).toHaveLength(1);
    expect((await call(`/api/records/${c.data.id}`, { method: "PUT", body: { ...weeding(), updated_at: c.data.updated_at } })).status).toBe(404);
  });
});

describe("race guard", () => {
  it("revision insert aborts the batch when the guarded UPDATE matched nothing", async () => {
    const c = await create(weeding());
    const batch = env.DB.batch([
      env.DB.prepare("UPDATE records SET notes = 'x' WHERE id = ? AND updated_at = 'stale'").bind(c.data.id),
      env.DB.prepare("INSERT INTO record_revisions (id, record_id, snapshot_json, changed_by, changed_at) VALUES ('rev_t', ?, CASE WHEN changes() = 1 THEN '{}' ELSE NULL END, 'm_a', 'x')").bind(c.data.id),
      env.DB.prepare("DELETE FROM record_members WHERE record_id = ?").bind(c.data.id),
    ]);
    await expect(batch).rejects.toThrow(/NOT NULL/);
    expect((await call(`/api/records/${c.data.id}`)).data.member_ids).toEqual(["m_a", "m_b"]);
  });
});
