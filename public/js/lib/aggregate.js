// Pure helpers shared by the browser (reports) and the server (stats API).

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

export function listNumericPaths(defs) {
  const out = [];
  for (const def of defs) {
    if (def.type === "number") out.push({ path: def.id, label: def.label, inGroup: false });
    if (def.type === "group") {
      for (const sub of def.fields || []) {
        if (sub.type === "number") out.push({ path: `${def.id}.${sub.id}`, label: `${def.label}／${sub.label}`, inGroup: true });
      }
    }
  }
  return out;
}
