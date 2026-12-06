import { describe, it, expect } from "vitest";
import { hoursToMinutes, minutesToHours } from "../public/js/lib/time.js";
import { fitWithin } from "../public/js/lib/image.js";
import { emptyData, toPayload, fromRecord, defaultSiteId } from "../public/js/lib/form-model.js";

const HARVEST = { id: "rt_harvest", plot_mode: "none", fields: [{ id: "f_items", label: "採收明細", type: "group", min_rows: 1, fields: [
  { id: "f_crop", label: "作物", type: "ref", ref: "crops", required: true },
  { id: "f_weight", label: "重量", type: "number", unit: "公斤", required: true },
  { id: "f_count", label: "數量", type: "number", units: ["個", "把"] },
] }] };
const MAINT = { id: "rt_maintenance", plot_mode: "none", fields: [
  { id: "f_machine", label: "農機", type: "ref", ref: "machines" },
  { id: "f_items", label: "項目", type: "multiselect", options: ["換機油", "磨刀"] },
  { id: "f_ok", label: "完成", type: "boolean" },
] };

describe("time helpers", () => {
  it("hoursToMinutes rounds to 15", () => {
    expect(hoursToMinutes(1.25)).toBe(75);
    expect(hoursToMinutes(0)).toBe(0);
    expect(hoursToMinutes(0.3)).toBe(15);
    expect(minutesToHours(90)).toBe(1.5);
  });
});

describe("image", () => {
  it("fitWithin keeps ratio and never upscales", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});

describe("form model", () => {
  it("emptyData gives one blank group row and empty multiselect", () => {
    expect(emptyData(HARVEST.fields)).toEqual({ f_items: [{ f_crop: "", f_weight: { value: "", unit: "公斤" }, f_count: { value: "", unit: "個" } }] });
    expect(emptyData(MAINT.fields)).toEqual({ f_machine: "", f_items: [], f_ok: false });
  });

  it("toPayload converts numbers and drops empty", () => {
    const state = {
      date: "2026-12-06", start_time: "", hours: 1.5, helper_count: 0, member_ids: ["m_a"], plot_ids: [], notes: " ",
      data: { f_items: [
        { f_crop: "c1", f_weight: { value: "2.3", unit: "公斤" }, f_count: { value: "", unit: "個" } },
        { f_crop: "", f_weight: { value: "", unit: "公斤" }, f_count: { value: "", unit: "個" } },
        { _row: "row_x", f_crop: "c2", f_weight: { value: "1", unit: "公斤" }, f_count: { value: "3", unit: "把" } },
      ] },
    };
    expect(toPayload(state, HARVEST)).toEqual({
      type_id: "rt_harvest", date: "2026-12-06", start_time: null, duration_min: 90, helper_count: 0,
      member_ids: ["m_a"], plot_ids: [], site_id: null, notes: "",
      data: { f_items: [
        { f_crop: "c1", f_weight: { value: 2.3, unit: "公斤" } },
        { _row: "row_x", f_crop: "c2", f_weight: { value: 1, unit: "公斤" }, f_count: { value: 3, unit: "把" } },
      ] },
    });
  });

  it("toPayload keeps false boolean and drops empty multiselect", () => {
    const p = toPayload({ date: "2026-12-06", start_time: "09:00", hours: 0, helper_count: 2, member_ids: ["m_a"], plot_ids: [], notes: "", data: { f_machine: "x", f_items: [], f_ok: false } }, MAINT);
    expect(p.data).toEqual({ f_machine: "x", f_ok: false });
    expect(p.start_time).toBe("09:00");
  });

  it("fromRecord round-trips toPayload", () => {
    const record = {
      id: "rec_1", type_id: "rt_harvest", date: "2026-12-06", start_time: null, duration_min: 90, helper_count: 1,
      member_ids: ["m_a"], plot_ids: [], site_id: "site_puzhua", notes: "n", updated_at: "u",
      data: { f_items: [{ _row: "row_1", f_crop: "c1", f_weight: { value: 2.3, unit: "公斤" } }] },
    };
    const state = fromRecord(record, HARVEST);
    expect(state.hours).toBe(1.5);
    expect(state.data.f_items[0].f_count).toEqual({ value: "", unit: "個" });
    const { type_id, date, start_time, duration_min, helper_count, member_ids, plot_ids, site_id, notes, data } = record;
    expect(toPayload(state, HARVEST)).toEqual({ type_id, date, start_time, duration_min, helper_count, member_ids, plot_ids, site_id, notes, data });
  });

  it("defaultSiteId picks the only active site, otherwise none", () => {
    expect(defaultSiteId([{ id: "s1", active: 1 }])).toBe("s1");
    expect(defaultSiteId([{ id: "s1", active: 1 }, { id: "s2", active: 0 }])).toBe("s1");
    expect(defaultSiteId([{ id: "s1", active: 1 }, { id: "s2", active: 1 }])).toBe("");
    expect(defaultSiteId([])).toBe("");
  });
});

import { nextCustomId } from "../public/js/lib/form-model.js";

describe("nextCustomId", () => {
  it("skips ids already used, including group sub-fields", () => {
    expect(nextCustomId([])).toBe("f_custom_1");
    expect(nextCustomId([{ id: "f_custom_1" }, { id: "f_g", type: "group", fields: [{ id: "f_custom_2" }] }])).toBe("f_custom_3");
  });
});
