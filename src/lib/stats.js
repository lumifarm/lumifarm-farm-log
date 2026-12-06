import { addDays } from "../../public/js/lib/time.js";
export { periodOf, sumByPeriod } from "../../public/js/lib/aggregate.js";

export function personHours(record, { membersOnly = false } = {}) {
  const people = record.member_ids.length + (membersOnly ? 0 : record.helper_count);
  return (record.duration_min / 60) * people;
}

export function monthlyPersonHours(records, opts = {}) {
  const map = new Map();
  for (const r of records) {
    const key = `${r.date.slice(0, 7)}|${r.type_id}`;
    map.set(key, (map.get(key) || 0) + personHours(r, opts));
  }
  return [...map.entries()]
    .map(([k, hours]) => {
      const [month, type_id] = k.split("|");
      return { month, type_id, hours };
    })
    .sort((a, b) => a.month.localeCompare(b.month) || a.type_id.localeCompare(b.type_id));
}

const str = (v) => (typeof v === "string" ? v : null);

const refId = (defs, kind) => (defs || []).find((d) => d.type === "ref" && d.ref === kind)?.id;

// Plot and crop refs are located by the type definition, so custom types work too.
export function numericPoints(records, path, fields) {
  const [first, second] = path.split(".");
  const groupDefs = fields.find((d) => d.id === first && d.type === "group")?.fields;
  const topPlot = refId(fields, "plots");
  const topCrop = refId(fields, "crops");
  const rowPlot = refId(groupDefs, "plots");
  const rowCrop = refId(groupDefs, "crops");
  const points = [];
  for (const r of records) {
    const singlePlot = r.all_plot_ids?.length === 1 ? r.all_plot_ids[0] : null;
    const recPlot = (topPlot && str(r.data[topPlot])) ?? singlePlot;
    const recCrop = (topCrop && str(r.data[topCrop])) ?? null;
    const push = (val, rowId, plot, crop) => {
      if (!val || typeof val.value !== "number") return;
      points.push({ record_id: r.id, row_id: rowId, date: r.date, value: val.value, unit: val.unit, plot_id: plot, crop_id: crop });
    };
    if (second === undefined) {
      push(r.data[first], null, recPlot, recCrop);
    } else {
      for (const row of Array.isArray(r.data[first]) ? r.data[first] : []) {
        push(row[second], row._row ?? null, (rowPlot && str(row[rowPlot])) ?? recPlot, (rowCrop && str(row[rowCrop])) ?? recCrop);
      }
    }
  }
  return points;
}

export function maintenanceDue(records, machines, today, soonDays = 7) {
  const latest = new Map();
  for (const r of records) {
    const id = r.data.f_machine;
    if (typeof id !== "string") continue;
    const cur = latest.get(id);
    if (!cur || r.date > cur.date || (r.date === cur.date && r.created_at > cur.created_at)) latest.set(id, r);
  }
  const soonLimit = addDays(today, soonDays);
  const out = [];
  for (const m of machines) {
    if (!m.active) continue;
    const next = latest.get(m.id)?.data.f_next_date;
    if (typeof next !== "string") continue;
    if (next < today) out.push({ machine_id: m.id, next_date: next, status: "overdue" });
    else if (next <= soonLimit) out.push({ machine_id: m.id, next_date: next, status: "soon" });
  }
  return out.sort((a, b) => a.next_date.localeCompare(b.next_date));
}
