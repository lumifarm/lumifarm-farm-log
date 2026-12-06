import { describe, it, expect } from "vitest";
import { personHours, monthlyPersonHours, numericPoints, sumByPeriod, maintenanceDue, periodOf } from "../src/lib/stats.js";
import { todayInTaipei } from "../public/js/lib/time.js";

const HARVEST_FIELDS = [{ id: "f_items", type: "group", fields: [
  { id: "f_crop", type: "ref", ref: "crops" }, { id: "f_plot", type: "ref", ref: "plots" }, { id: "f_weight", type: "number", unit: "公斤" }] }];
const FUEL_FIELDS = [{ id: "f_fuel", type: "number", unit: "公升" }];
const rec = (o) => ({ id: "r", type_id: "rt_weeding", date: "2026-12-06", created_at: "2026-12-06T00:00:00Z", duration_min: 120, helper_count: 0, member_ids: ["m_a", "m_b"], plot_ids: [], all_plot_ids: [], data: {}, ...o });

describe("person hours", () => {
  it("personHours counts helpers unless membersOnly", () => {
    const r = rec({ helper_count: 6 });
    expect(personHours(r, { membersOnly: false })).toBe(16);
    expect(personHours(r, { membersOnly: true })).toBe(4);
  });

  it("monthlyPersonHours groups by month and type", () => {
    const rows = monthlyPersonHours([
      rec({ date: "2026-11-02" }), rec({ date: "2026-11-20", duration_min: 60 }), rec({ date: "2026-12-01", type_id: "rt_harvest", member_ids: ["m_a"] }),
    ], { membersOnly: false });
    expect(rows).toEqual([
      { month: "2026-11", type_id: "rt_weeding", hours: 6 },
      { month: "2026-12", type_id: "rt_harvest", hours: 2 },
    ]);
  });
});

describe("numeric points", () => {
  it("numericPoints reads group rows", () => {
    const r = rec({ id: "h1", type_id: "rt_harvest", data: { f_items: [
      { _row: "row_1", f_crop: "c1", f_plot: "p1", f_weight: { value: 2.3, unit: "公斤" } },
      { _row: "row_2", f_crop: "c2", f_plot: "p2", f_weight: { value: 1.1, unit: "公斤" } },
      { _row: "row_3", f_crop: "c3", f_plot: "p2" },
    ] } });
    expect(numericPoints([r], "f_items.f_weight", HARVEST_FIELDS)).toEqual([
      { record_id: "h1", row_id: "row_1", date: "2026-12-06", value: 2.3, unit: "公斤", plot_id: "p1", crop_id: "c1" },
      { record_id: "h1", row_id: "row_2", date: "2026-12-06", value: 1.1, unit: "公斤", plot_id: "p2", crop_id: "c2" },
    ]);
  });

  it("numericPoints uses single record plot for flat fields", () => {
    const r = rec({ id: "m1", plot_ids: ["p9"], all_plot_ids: ["p9"], data: { f_fuel: { value: 1.5, unit: "公升" } } });
    expect(numericPoints([r], "f_fuel", FUEL_FIELDS)).toEqual([{ record_id: "m1", row_id: null, date: "2026-12-06", value: 1.5, unit: "公升", plot_id: "p9", crop_id: null }]);
    const two = rec({ id: "m2", plot_ids: ["p1", "p2"], all_plot_ids: ["p1", "p2"], data: { f_fuel: { value: 1, unit: "公升" } } });
    expect(numericPoints([two], "f_fuel", FUEL_FIELDS)[0].plot_id).toBeNull();
  });

  it("sumByPeriod never mixes units", () => {
    const pts = [
      { date: "2026-12-01", value: 3, unit: "株", crop_id: "c" },
      { date: "2026-12-09", value: 2, unit: "盤", crop_id: "c" },
      { date: "2026-12-20", value: 4, unit: "株", crop_id: "c" },
    ];
    expect(sumByPeriod(pts, "month", (p) => p.crop_id)).toEqual([
      { period: "2026-12", key: "c", unit: "株", sum: 7, count: 2 },
      { period: "2026-12", key: "c", unit: "盤", sum: 2, count: 1 },
    ]);
  });

  it("quarter label", () => {
    expect(periodOf("2026-11-03", "quarter")).toBe("2026-Q4");
    expect(periodOf("2026-01-31", "quarter")).toBe("2026-Q1");
    expect(periodOf("2026-11-03", "month")).toBe("2026-11");
  });
});

describe("maintenance", () => {
  it("maintenanceDue marks overdue and soon", () => {
    const machines = [{ id: "a", active: 1 }, { id: "b", active: 1 }, { id: "c", active: 1 }, { id: "d", active: 0 }];
    const m = (id, date, next, created = "2026-01-01T00:00:00Z") => rec({ type_id: "rt_maintenance", date, created_at: created, data: { f_machine: id, ...(next ? { f_next_date: next } : {}) } });
    const records = [
      m("a", "2026-10-01", "2026-12-01"),
      m("b", "2026-10-01", "2026-12-01"), m("b", "2026-12-02", "2027-03-01"),
      m("c", "2026-11-01", "2026-12-10"),
      m("d", "2026-11-01", "2026-11-02"),
    ];
    expect(maintenanceDue(records, machines, "2026-12-06")).toEqual([
      { machine_id: "a", next_date: "2026-12-01", status: "overdue" },
      { machine_id: "c", next_date: "2026-12-10", status: "soon" },
    ]);
  });
});

describe("time", () => {
  it("todayInTaipei uses Asia/Taipei", () => {
    expect(todayInTaipei(new Date("2026-12-06T16:30:00Z"))).toBe("2026-12-07");
    expect(todayInTaipei(new Date("2026-12-06T15:59:00Z"))).toBe("2026-12-06");
  });
});
