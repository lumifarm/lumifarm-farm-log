import { addDays } from "../../public/js/lib/time.js";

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

export function numericPoints(records, path) {
  const [first, second] = path.split(".");
  const points = [];
  for (const r of records) {
    const singlePlot = r.all_plot_ids?.length === 1 ? r.all_plot_ids[0] : null;
    const recPlot = str(r.data.f_plot) ?? singlePlot;
    const recCrop = str(r.data.f_crop);
    const push = (val, rowId, plot, crop) => {
      if (!val || typeof val.value !== "number") return;
      points.push({ record_id: r.id, row_id: rowId, date: r.date, value: val.value, unit: val.unit, plot_id: plot, crop_id: crop });
    };
    if (second === undefined) {
      push(r.data[first], null, recPlot, recCrop);
    } else {
      for (const row of Array.isArray(r.data[first]) ? r.data[first] : []) {
        push(row[second], row._row ?? null, str(row.f_plot) ?? recPlot, str(row.f_crop) ?? recCrop);
      }
    }
  }
  return points;
}

export function periodOf(date, period) {
  if (period === "quarter") return `${date.slice(0, 4)}-Q${Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1}`;
  return date.slice(0, 7);
}

export function sumByPeriod(points, period, keyOf) {
  const map = new Map();
  for (const p of points) {
    const key = keyOf(p) ?? "";
    const id = JSON.stringify([periodOf(p.date, period), key, p.unit]);
    const cur = map.get(id) || { period: periodOf(p.date, period), key, unit: p.unit, sum: 0, count: 0 };
    cur.sum += p.value;
    cur.count += 1;
    map.set(id, cur);
  }
  return [...map.values()].sort((a, b) => a.period.localeCompare(b.period) || String(a.key).localeCompare(String(b.key)) || a.unit.localeCompare(b.unit));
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
