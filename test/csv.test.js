import { describe, it, expect } from "vitest";
import { recordsToCsv } from "../src/lib/csv.js";

const lookups = {
  members: new Map([["m_a", "甲"], ["m_b", "乙"]]),
  plots: new Map([["p1", "東區"], ["p2", "西區"]]),
  crops: new Map([["c1", "地瓜葉"], ["c2", "茄子"]]),
  machines: new Map(), materials: new Map(), sites: new Map([["site_puzhua", "樸爪農園"]]),
};
const HARVEST = { key: "harvest", fields: [{ id: "f_items", label: "採收明細", type: "group", fields: [
  { id: "f_crop", label: "作物", type: "ref", ref: "crops" },
  { id: "f_weight", label: "重量", type: "number", unit: "公斤" },
  { id: "f_grade", label: "品質", type: "select", options: ["A"], hidden: true },
] }] };
const base = { id: "rec_1", date: "2026-12-06", start_time: null, duration_min: 90, helper_count: 1, member_ids: ["m_a"], site_id: "site_puzhua", all_plot_ids: ["p1", "p2"], notes: "" };

describe("csv", () => {
  it("csv one line per harvest row with BOM and CRLF", () => {
    const csv = recordsToCsv(HARVEST, [{ ...base, data: { f_items: [
      { _row: "row_1", f_crop: "c1", f_weight: { value: 2.3, unit: "公斤" } },
      { _row: "row_2", f_crop: "c2", f_weight: { value: 1.1, unit: "公斤" } },
    ] } }], lookups);
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("紀錄ID,日期,開始時間,工時(小時),參與成員,其他幫忙人數,人時,場域,區塊,備註,明細ID,作物,重量,重量_單位,品質");
    expect(lines[1]).toBe("rec_1,2026-12-06,,1.5,甲,1,3,樸爪農園,東區、西區,,row_1,地瓜葉,2.3,公斤,");
    expect(lines[2]).toBe("rec_1,2026-12-06,,1.5,甲,1,3,樸爪農園,東區、西區,,row_2,茄子,1.1,公斤,");
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe("");
  });

  it("csv quotes commas and newlines", () => {
    const type = { key: "weeding", fields: [{ id: "f_m", label: "方式", type: "multiselect", options: ["a", "b"] }] };
    const csv = recordsToCsv(type, [{ ...base, notes: '有,逗號\n還有"引號"', data: { f_m: ["a", "b"] } }], lookups);
    expect(csv).toContain('"有,逗號\n還有""引號"""');
    expect(csv).toContain("a、b");
  });

  it("csv includes hidden field values", () => {
    const csv = recordsToCsv(HARVEST, [{ ...base, data: { f_items: [{ _row: "row_1", f_crop: "c1", f_weight: { value: 1, unit: "公斤" }, f_grade: "A" } ] } }], lookups);
    expect(csv.split("\r\n")[1].endsWith(",A")).toBe(true);
  });

  it("csv record without group rows still outputs one line", () => {
    const csv = recordsToCsv(HARVEST, [{ ...base, data: {} }], lookups);
    expect(csv.split("\r\n")).toHaveLength(3);
  });

  it("csv neutralizes formula injection", () => {
    const type = { key: "t", fields: [{ id: "f_t", label: "文字", type: "text" }] };
    const csv = recordsToCsv(type, [{ ...base, data: { f_t: "=HYPERLINK(1)" } }], lookups);
    expect(csv).toContain("'=HYPERLINK(1)");
  });
});
