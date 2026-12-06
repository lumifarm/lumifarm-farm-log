import { describe, it, expect } from "vitest";
import { validateTypeDefs, validateRecordData, listNumericPaths } from "../src/lib/fields.js";

const HARVEST_DEFS = [
  {
    id: "f_items", label: "採收明細", type: "group", min_rows: 1, fields: [
      { id: "f_crop", label: "作物", type: "ref", ref: "crops", required: true },
      { id: "f_plot", label: "區塊", type: "ref", ref: "plots", required: true },
      { id: "f_weight", label: "重量", type: "number", unit: "公斤", required: true },
      { id: "f_count", label: "數量", type: "number", units: ["個", "把", "株"] },
      { id: "f_grade", label: "品質", type: "select", options: ["A", "B", "C"] },
    ],
  },
];
const yes = () => true;
const clone = (x) => structuredClone(x);

describe("validateTypeDefs", () => {
  it("accepts valid defs", () => {
    expect(validateTypeDefs(HARVEST_DEFS, null)).toEqual([]);
  });

  it("rejects bad id", () => {
    expect(validateTypeDefs([{ id: "Fuel", label: "x", type: "text" }], null)).not.toEqual([]);
  });

  it("rejects unknown type and missing label", () => {
    expect(validateTypeDefs([{ id: "f_a", label: "x", type: "color" }], null)).not.toEqual([]);
    expect(validateTypeDefs([{ id: "f_a", label: "", type: "text" }], null)).not.toEqual([]);
  });

  it("rejects duplicate ids across group", () => {
    const defs = [{ id: "f_crop", label: "x", type: "text" }, ...clone(HARVEST_DEFS)];
    expect(validateTypeDefs(defs, null)).not.toEqual([]);
  });

  it("rejects nested group and second group", () => {
    const nested = clone(HARVEST_DEFS);
    nested[0].fields.push({ id: "f_sub", label: "x", type: "group", fields: [] });
    expect(validateTypeDefs(nested, null)).not.toEqual([]);
    const two = [...clone(HARVEST_DEFS), { id: "f_more", label: "y", type: "group", fields: [{ id: "f_z", label: "z", type: "text" }] }];
    expect(validateTypeDefs(two, null)).not.toEqual([]);
  });

  it("rejects number without unit or with both unit and units", () => {
    expect(validateTypeDefs([{ id: "f_n", label: "n", type: "number" }], null)).not.toEqual([]);
    expect(validateTypeDefs([{ id: "f_n", label: "n", type: "number", unit: "kg", units: ["kg"] }], null)).not.toEqual([]);
    expect(validateTypeDefs([{ id: "f_n", label: "n", type: "number", units: [] }], null)).not.toEqual([]);
  });

  it("rejects ref to unknown list and select without options", () => {
    expect(validateTypeDefs([{ id: "f_r", label: "r", type: "ref", ref: "people" }], null)).not.toEqual([]);
    expect(validateTypeDefs([{ id: "f_s", label: "s", type: "select", options: [] }], null)).not.toEqual([]);
  });

  it("rejects removing a field", () => {
    const next = clone(HARVEST_DEFS);
    next[0].fields = next[0].fields.filter((f) => f.id !== "f_grade");
    const errors = validateTypeDefs(next, HARVEST_DEFS);
    expect(errors.join()).toContain("不能刪除");
  });

  it("allows hiding a field and changing its label", () => {
    const next = clone(HARVEST_DEFS);
    next[0].fields[4].hidden = true;
    next[0].fields[4].label = "等級";
    expect(validateTypeDefs(next, HARVEST_DEFS)).toEqual([]);
  });

  it("rejects changing field type or ref target", () => {
    const t = clone(HARVEST_DEFS);
    t[0].fields[4].type = "text";
    expect(validateTypeDefs(t, HARVEST_DEFS)).not.toEqual([]);
    const r = clone(HARVEST_DEFS);
    r[0].fields[0].ref = "materials";
    expect(validateTypeDefs(r, HARVEST_DEFS)).not.toEqual([]);
  });

  it("rejects changing fixed unit or removing from units", () => {
    const u = clone(HARVEST_DEFS);
    u[0].fields[2].unit = "公克";
    expect(validateTypeDefs(u, HARVEST_DEFS)).not.toEqual([]);
    const us = clone(HARVEST_DEFS);
    us[0].fields[3].units = ["個", "株"];
    expect(validateTypeDefs(us, HARVEST_DEFS)).not.toEqual([]);
    const toMulti = clone(HARVEST_DEFS);
    toMulti[0].fields[2] = { ...toMulti[0].fields[2], unit: undefined, units: ["公斤", "公克"] };
    expect(validateTypeDefs(toMulti, HARVEST_DEFS)).not.toEqual([]);
  });

  it("allows appending to units and options", () => {
    const n = clone(HARVEST_DEFS);
    n[0].fields[3].units.push("箱");
    n[0].fields[4].options.push("D");
    n[0].fields.push({ id: "f_note", label: "備註", type: "text" });
    expect(validateTypeDefs(n, HARVEST_DEFS)).toEqual([]);
  });

  it("rejects removing a select option", () => {
    const n = clone(HARVEST_DEFS);
    n[0].fields[4].options = ["A", "B"];
    expect(validateTypeDefs(n, HARVEST_DEFS)).not.toEqual([]);
  });
});

describe("validateRecordData", () => {
  it("fills fixed unit", () => {
    const { errors, data } = validateRecordData([{ id: "f_fuel", label: "油料", type: "number", unit: "公升" }], { f_fuel: { value: 1.5 } }, yes);
    expect(errors).toEqual([]);
    expect(data.f_fuel).toEqual({ value: 1.5, unit: "公升" });
  });

  it("accepts unit from units and rejects unit not in units", () => {
    const defs = [{ id: "f_qty", label: "數量", type: "number", units: ["株", "盤"] }];
    expect(validateRecordData(defs, { f_qty: { value: 3, unit: "盤" } }, yes).errors).toEqual([]);
    expect(validateRecordData(defs, { f_qty: { value: 3, unit: "箱" } }, yes).errors).not.toEqual([]);
    expect(validateRecordData(defs, { f_qty: { value: "3", unit: "盤" } }, yes).errors).not.toEqual([]);
  });

  it("rejects unknown keys", () => {
    expect(validateRecordData([], { f_nope: 1 }, yes).errors).not.toEqual([]);
  });

  it("requires required fields but not hidden ones", () => {
    const defs = [{ id: "f_a", label: "甲", type: "text", required: true }];
    expect(validateRecordData(defs, {}, yes).errors.join()).toContain("甲");
    expect(validateRecordData([{ ...defs[0], hidden: true }], {}, yes).errors).toEqual([]);
  });

  it("rejects missing ref id", () => {
    const defs = [{ id: "f_m", label: "農機", type: "ref", ref: "machines" }];
    expect(validateRecordData(defs, { f_m: "x" }, () => false).errors).not.toEqual([]);
  });

  it("validates select, multiselect, boolean and text", () => {
    const defs = [
      { id: "f_s", label: "s", type: "select", options: ["A", "B"] },
      { id: "f_ms", label: "ms", type: "multiselect", options: ["A", "B"] },
      { id: "f_b", label: "b", type: "boolean" },
      { id: "f_t", label: "t", type: "text" },
    ];
    expect(validateRecordData(defs, { f_s: "A", f_ms: ["A", "B"], f_b: false, f_t: "hi" }, yes).errors).toEqual([]);
    expect(validateRecordData(defs, { f_s: "C" }, yes).errors).not.toEqual([]);
    expect(validateRecordData(defs, { f_ms: ["A", "A"] }, yes).errors).not.toEqual([]);
    expect(validateRecordData(defs, { f_b: "yes" }, yes).errors).not.toEqual([]);
    expect(validateRecordData(defs, { f_t: "x".repeat(2001) }, yes).errors).not.toEqual([]);
  });

  it("drops null optional values", () => {
    const { errors, data } = validateRecordData([{ id: "f_t", label: "t", type: "text" }], { f_t: null }, yes);
    expect(errors).toEqual([]);
    expect(data).toEqual({});
  });

  it("assigns _row to new group rows and keeps existing _row", () => {
    const rows = [
      { f_crop: "c1", f_plot: "p1", f_weight: { value: 2 } },
      { _row: "row_keep", f_crop: "c2", f_plot: "p2", f_weight: { value: 1 } },
    ];
    const { errors, data } = validateRecordData(HARVEST_DEFS, { f_items: rows }, yes);
    expect(errors).toEqual([]);
    expect(data.f_items[0]._row).toMatch(/^row_/);
    expect(data.f_items[1]._row).toBe("row_keep");
    expect(data.f_items[0].f_weight).toEqual({ value: 2, unit: "公斤" });
  });

  it("enforces min_rows and required fields inside rows", () => {
    expect(validateRecordData(HARVEST_DEFS, { f_items: [] }, yes).errors).not.toEqual([]);
    expect(validateRecordData(HARVEST_DEFS, {}, yes).errors).not.toEqual([]);
    expect(validateRecordData(HARVEST_DEFS, { f_items: [{ f_crop: "c" }] }, yes).errors).not.toEqual([]);
  });

  it("rejects invalid date string", () => {
    const defs = [{ id: "f_d", label: "日期", type: "date" }];
    expect(validateRecordData(defs, { f_d: "2026-02-30" }, yes).errors).not.toEqual([]);
    expect(validateRecordData(defs, { f_d: "2026-02-28" }, yes).errors).toEqual([]);
  });

  it("old record stays valid after field hidden", () => {
    const defs = clone(HARVEST_DEFS);
    defs[0].fields[4].hidden = true;
    const data = { f_items: [{ _row: "row_1", f_crop: "c", f_plot: "p", f_weight: { value: 1, unit: "公斤" }, f_grade: "A" }] };
    expect(validateRecordData(defs, data, yes).errors).toEqual([]);
  });
});

describe("listNumericPaths", () => {
  it("includes group sub-fields", () => {
    const paths = listNumericPaths([{ id: "f_fuel", label: "油料", type: "number", unit: "公升", hidden: true }, ...HARVEST_DEFS]);
    expect(paths).toEqual([
      { path: "f_fuel", label: "油料", inGroup: false },
      { path: "f_items.f_weight", label: "採收明細／重量", inGroup: true },
      { path: "f_items.f_count", label: "採收明細／數量", inGroup: true },
    ]);
  });
});
