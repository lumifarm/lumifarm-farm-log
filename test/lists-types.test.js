import { describe, it, expect, beforeEach } from "vitest";
import { seedMembers, call } from "./helpers.js";
import { validateTypeDefs } from "../src/lib/fields.js";

beforeEach(seedMembers);

describe("bootstrap", () => {
  it("returns 8 seeded types with parsed fields", async () => {
    const { status, data } = await call("/api/bootstrap");
    expect(status).toBe(200);
    expect(data.me.id).toBe("m_a");
    expect(data.record_types.map((t) => t.key)).toEqual(["machine_use", "planting", "weeding", "soil_amend", "maintenance", "harvest", "soil_test", "residue_test"]);
    const harvest = data.record_types.find((t) => t.key === "harvest");
    expect(harvest.id).toBe("rt_harvest");
    expect(harvest.fields[0].type).toBe("group");
    expect(data.members.map((m) => m.id).sort()).toEqual(["m_a", "m_b"]);
    expect(data.members[0]).not.toHaveProperty("email");
    for (const k of ["plots", "machines", "crops", "materials"]) expect(Array.isArray(data[k])).toBe(true);
  });

  it("seed defs pass validateTypeDefs", async () => {
    const { data } = await call("/api/bootstrap");
    for (const t of data.record_types) expect(validateTypeDefs(t.fields, null)).toEqual([]);
  });
});

describe("lists", () => {
  it("creates and deactivates a plot", async () => {
    const created = await call("/api/lists/plots", { method: "POST", body: { name: "東區", area_m2: 120 } });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ name: "東區", area_m2: 120, active: 1 });
    expect(created.data.id).toMatch(/^plot_/);
    const updated = await call(`/api/lists/plots/${created.data.id}`, { method: "PUT", body: { active: 0 } });
    expect(updated.status).toBe(200);
    expect(updated.data.active).toBe(0);
    expect(updated.data.name).toBe("東區");
  });

  it("rejects blank name", async () => {
    const r = await call("/api/lists/crops", { method: "POST", body: { name: "  " } });
    expect(r.status).toBe(400);
    expect(r.data.error.code).toBe("invalid");
  });

  it("rejects unknown list kind with 404", async () => {
    expect((await call("/api/lists/people", { method: "POST", body: { name: "x" } })).status).toBe(404);
  });

  it("ignores unknown columns", async () => {
    const r = await call("/api/lists/machines", { method: "POST", body: { name: "割草機", kind: "割草", id: "hack", evil: 1 } });
    expect(r.status).toBe(201);
    expect(r.data.id).not.toBe("hack");
    expect(r.data).not.toHaveProperty("evil");
  });

  it("returns 404 when updating a missing item", async () => {
    expect((await call("/api/lists/plots/plot_missing", { method: "PUT", body: { name: "x" } })).status).toBe(404);
  });
});

describe("record types", () => {
  const custom = { key: "observe", name: "觀察", icon: "👀", plot_mode: "multi", sort: 90, fields: [{ id: "f_custom_1", label: "內容", type: "text" }] };

  it("creates a custom type", async () => {
    const r = await call("/api/record-types", { method: "POST", body: custom });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ key: "observe", name: "觀察", plot_mode: "multi", active: 1 });
    expect(r.data.fields).toEqual(custom.fields);
  });

  it("rejects duplicate key and bad plot_mode", async () => {
    expect((await call("/api/record-types", { method: "POST", body: { ...custom, key: "harvest" } })).status).toBe(400);
    expect((await call("/api/record-types", { method: "POST", body: { ...custom, key: "obs2", plot_mode: "all" } })).status).toBe(400);
  });

  it("rejects type update that removes a field with 400 invalid_fields", async () => {
    const { data } = await call("/api/bootstrap");
    const weeding = data.record_types.find((t) => t.key === "weeding");
    const r = await call(`/api/record-types/${weeding.id}`, { method: "PUT", body: { ...weeding, fields: weeding.fields.slice(1) } });
    expect(r.status).toBe(400);
    expect(r.data.error.code).toBe("invalid_fields");
    expect(r.data.error.message).toContain("不能刪除");
  });

  it("allows type update that hides a field", async () => {
    const { data } = await call("/api/bootstrap");
    const weeding = data.record_types.find((t) => t.key === "weeding");
    const fields = weeding.fields.map((f) => (f.id === "f_residue" ? { ...f, hidden: true } : f));
    const r = await call(`/api/record-types/${weeding.id}`, { method: "PUT", body: { ...weeding, name: "除草作業", fields } });
    expect(r.status).toBe(200);
    expect(r.data.name).toBe("除草作業");
    expect(r.data.key).toBe("weeding");
    expect(r.data.fields.find((f) => f.id === "f_residue").hidden).toBe(true);
  });

  it("does not allow changing key", async () => {
    const r = await call("/api/record-types/rt_planting", { method: "PUT", body: { key: "plant2", name: "種植", plot_mode: "multi", fields: (await call("/api/bootstrap")).data.record_types[1].fields } });
    expect(r.status).toBe(200);
    expect(r.data.key).toBe("planting");
  });
});
