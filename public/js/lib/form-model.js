function emptyValue(def) {
  switch (def.type) {
    case "number": return { value: "", unit: def.unit ?? def.units[0] };
    case "multiselect": return [];
    case "boolean": return false;
    case "group": return [emptyRow(def)];
    default: return "";
  }
}

export function emptyRow(groupDef) {
  return Object.fromEntries(groupDef.fields.map((f) => [f.id, emptyValue(f)]));
}

export function emptyData(defs) {
  return Object.fromEntries(defs.filter((d) => !d.hidden).map((d) => [d.id, emptyValue(d)]));
}

function cleanValue(def, v) {
  switch (def.type) {
    case "number": {
      if (!v || String(v.value).trim() === "") return undefined;
      const n = Number(v.value);
      return { value: n, unit: v.unit };
    }
    case "multiselect": return Array.isArray(v) && v.length ? v : undefined;
    case "boolean": return typeof v === "boolean" ? v : undefined;
    case "text": return typeof v === "string" && v.trim() !== "" ? v : undefined;
    default: return v === "" || v === null || v === undefined ? undefined : v;
  }
}

function cleanFlat(defs, values) {
  const out = {};
  if (values._row) out._row = values._row;
  for (const def of defs) {
    if (!(def.id in values)) continue;
    if (def.type === "group") {
      const rows = (values[def.id] || []).map((row) => cleanFlat(def.fields, row)).filter((row) => Object.keys(row).some((k) => k !== "_row"));
      if (rows.length) out[def.id] = rows;
      continue;
    }
    const v = cleanValue(def, values[def.id]);
    if (v !== undefined) out[def.id] = v;
  }
  return out;
}

export function toPayload(state, type) {
  return {
    type_id: type.id,
    date: state.date,
    start_time: state.start_time ? state.start_time : null,
    duration_min: Math.round((Number(state.hours) * 60) / 15) * 15,
    helper_count: Number(state.helper_count) || 0,
    member_ids: state.member_ids,
    plot_ids: type.plot_mode === "none" ? [] : state.plot_ids,
    site_id: state.site_id || null,
    notes: (state.notes || "").trim(),
    data: cleanFlat(type.fields, state.data),
  };
}

function fillValue(def, v) {
  if (v === undefined || v === null) return emptyValue(def);
  if (def.type === "number") return { value: String(v.value), unit: v.unit };
  if (def.type === "group") return v.map((row) => fillRow(def.fields, row));
  return v;
}

function fillRow(defs, row) {
  const out = row._row ? { _row: row._row } : {};
  for (const d of defs) out[d.id] = fillValue(d, row[d.id]);
  return out;
}

export function fromRecord(record, type) {
  const data = {};
  for (const def of type.fields) {
    if (def.hidden && record.data[def.id] === undefined) continue;
    data[def.id] = fillValue(def, record.data[def.id]);
  }
  return {
    date: record.date,
    start_time: record.start_time ?? "",
    hours: record.duration_min / 60,
    helper_count: record.helper_count,
    member_ids: [...record.member_ids],
    plot_ids: [...record.plot_ids],
    site_id: record.site_id ?? "",
    notes: record.notes,
    data,
  };
}

// A new record starts at the only active site; with several, the person picks (or leaves it blank).
export function defaultSiteId(sites) {
  const active = sites.filter((s) => s.active);
  return active.length === 1 ? active[0].id : "";
}

export function nextCustomId(fields) {
  const used = new Set();
  for (const f of fields) {
    used.add(f.id);
    for (const sub of f.fields || []) used.add(sub.id);
  }
  let n = 1;
  while (used.has(`f_custom_${n}`)) n += 1;
  return `f_custom_${n}`;
}
