import { personHours } from "./stats.js";

function cell(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function headerFor(def) {
  return def.type === "number" ? [def.label, `${def.label}_單位`] : [def.label];
}

function valueFor(def, value, lookups) {
  if (value === undefined || value === null) return def.type === "number" ? ["", ""] : [""];
  switch (def.type) {
    case "number": return [value.value, value.unit];
    case "multiselect": return [value.join("、")];
    case "boolean": return [value ? "是" : "否"];
    case "ref": return [lookups[def.ref]?.get(value) ?? value];
    default: return [value];
  }
}

const names = (ids, map) => ids.map((id) => map.get(id) ?? id).join("、");

export function recordsToCsv(type, records, lookups) {
  const flat = type.fields.filter((f) => f.type !== "group");
  const group = type.fields.find((f) => f.type === "group");
  const header = ["紀錄ID", "日期", "開始時間", "工時(小時)", "參與成員", "其他幫忙人數", "人時", "場域", "區塊", "備註",
    ...flat.flatMap(headerFor), ...(group ? ["明細ID", ...group.fields.flatMap(headerFor)] : [])];
  const lines = [header.map(cell).join(",")];
  for (const r of records) {
    const base = [r.id, r.date, r.start_time, r.duration_min / 60, names(r.member_ids, lookups.members), r.helper_count,
      personHours(r), r.site_id ? (lookups.sites?.get(r.site_id) ?? r.site_id) : "", names(r.all_plot_ids ?? r.plot_ids, lookups.plots), r.notes,
      ...flat.flatMap((f) => valueFor(f, r.data[f.id], lookups))];
    if (!group) {
      lines.push(base.map(cell).join(","));
      continue;
    }
    const rows = Array.isArray(r.data[group.id]) && r.data[group.id].length ? r.data[group.id] : [null];
    for (const row of rows) {
      const tail = row ? [row._row, ...group.fields.flatMap((f) => valueFor(f, row[f.id], lookups))] : ["", ...group.fields.flatMap(headerFor).map(() => "")];
      lines.push([...base, ...tail].map(cell).join(","));
    }
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
