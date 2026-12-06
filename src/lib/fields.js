import { newId } from "./ids.js";

export const FIELD_TYPES = ["number", "text", "select", "multiselect", "date", "ref", "boolean", "group"];
export const REF_KINDS = ["plots", "machines", "crops", "materials"];

const ID_RE = /^f_[a-z0-9_]{1,40}$/;
const TEXT_MAX = 2000;

function isNonEmptyString(s) {
  return typeof s === "string" && s.trim() !== "";
}

function validateOne(def, errors, seen, depth) {
  const where = `欄位「${def?.label || def?.id || "?"}」`;
  if (!def || typeof def !== "object") {
    errors.push("欄位定義格式錯誤");
    return;
  }
  if (typeof def.id !== "string" || !ID_RE.test(def.id)) errors.push(`${where} 的 id 格式錯誤`);
  else if (seen.has(def.id)) errors.push(`${where} 的 id 重複：${def.id}`);
  else seen.add(def.id);
  if (!isNonEmptyString(def.label)) errors.push(`${where} 缺少名稱`);
  if (!FIELD_TYPES.includes(def.type)) {
    errors.push(`${where} 的型別不支援`);
    return;
  }
  if (def.type === "number") {
    const hasUnit = isNonEmptyString(def.unit);
    const hasUnits = def.units !== undefined;
    if (hasUnit === hasUnits) errors.push(`${where} 必須設定一個固定單位或一組可選單位`);
    if (hasUnits && (!Array.isArray(def.units) || def.units.length === 0 || !def.units.every(isNonEmptyString) || new Set(def.units).size !== def.units.length)) {
      errors.push(`${where} 的可選單位格式錯誤`);
    }
  }
  if (def.type === "select" || def.type === "multiselect") {
    if (!Array.isArray(def.options) || def.options.length === 0 || !def.options.every(isNonEmptyString) || new Set(def.options).size !== def.options.length) {
      errors.push(`${where} 的選項格式錯誤`);
    }
  }
  if (def.type === "ref" && !REF_KINDS.includes(def.ref)) errors.push(`${where} 參照的清單不存在`);
  if (def.type === "group") {
    if (depth > 0) errors.push(`${where}：明細裡不能再放明細`);
    if (!Array.isArray(def.fields) || def.fields.length === 0) errors.push(`${where} 至少要有一個子欄位`);
    else for (const sub of def.fields) validateOne(sub, errors, seen, depth + 1);
    if (def.min_rows !== undefined && !(Number.isInteger(def.min_rows) && def.min_rows >= 0)) errors.push(`${where} 的最少列數格式錯誤`);
  }
}

function compareWithPrev(nextList, prevList, errors) {
  const nextById = new Map(nextList.map((d) => [d.id, d]));
  for (const prev of prevList) {
    const next = nextById.get(prev.id);
    const where = `欄位「${prev.label}」`;
    if (!next) {
      errors.push(`${where} 不能刪除，請改成隱藏`);
      continue;
    }
    if (next.type !== prev.type) {
      errors.push(`${where} 的型別不能修改`);
      continue;
    }
    if (prev.type === "ref" && next.ref !== prev.ref) errors.push(`${where} 參照的清單不能修改`);
    if (prev.type === "number") {
      if (prev.unit !== undefined) {
        if (next.unit !== prev.unit) errors.push(`${where} 的單位不能修改`);
      } else if (!Array.isArray(next.units) || !prev.units.every((u) => next.units.includes(u))) {
        errors.push(`${where} 的單位只能新增，不能刪除或改名`);
      }
    }
    if ((prev.type === "select" || prev.type === "multiselect") && (!Array.isArray(next.options) || !prev.options.every((o) => next.options.includes(o)))) {
      errors.push(`${where} 的選項只能新增，不能刪除或改名`);
    }
    if (prev.type === "group" && Array.isArray(next.fields)) compareWithPrev(next.fields, prev.fields || [], errors);
  }
}

export function validateTypeDefs(next, prev) {
  const errors = [];
  if (!Array.isArray(next)) return ["欄位定義必須是陣列"];
  const seen = new Set();
  for (const def of next) validateOne(def, errors, seen, 0);
  if (next.filter((d) => d?.type === "group").length > 1) errors.push("一個類型最多只能有一個明細欄位");
  if (Array.isArray(prev)) compareWithPrev(next, prev, errors);
  return errors;
}

function isValidDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function validateValue(def, value, refExists, errors, prefix) {
  const where = `${prefix}「${def.label}」`;
  switch (def.type) {
    case "number": {
      if (!value || typeof value !== "object" || typeof value.value !== "number" || !Number.isFinite(value.value)) {
        errors.push(`${where} 必須是數字`);
        return undefined;
      }
      let unit;
      if (def.unit !== undefined) unit = def.unit;
      else if (def.units.includes(value.unit)) unit = value.unit;
      else {
        errors.push(`${where} 的單位不正確`);
        return undefined;
      }
      return { value: value.value, unit };
    }
    case "text":
      if (typeof value !== "string" || value.length > TEXT_MAX) {
        errors.push(`${where} 必須是 ${TEXT_MAX} 字以內的文字`);
        return undefined;
      }
      return value;
    case "select":
      if (!def.options.includes(value)) {
        errors.push(`${where} 的選項不正確`);
        return undefined;
      }
      return value;
    case "multiselect":
      if (!Array.isArray(value) || new Set(value).size !== value.length || !value.every((v) => def.options.includes(v))) {
        errors.push(`${where} 的選項不正確`);
        return undefined;
      }
      return value;
    case "date":
      if (!isValidDate(value)) {
        errors.push(`${where} 不是有效的日期`);
        return undefined;
      }
      return value;
    case "ref":
      if (typeof value !== "string" || !refExists(def.ref, value)) {
        errors.push(`${where} 選到的項目不存在`);
        return undefined;
      }
      return value;
    case "boolean":
      if (typeof value !== "boolean") {
        errors.push(`${where} 格式不正確`);
        return undefined;
      }
      return value;
    default:
      errors.push(`${where} 的型別不支援`);
      return undefined;
  }
}

function validateFlat(defs, data, refExists, errors, prefix) {
  const out = {};
  const known = new Set(defs.map((d) => d.id));
  for (const key of Object.keys(data)) {
    if (key === "_row") continue;
    if (!known.has(key)) errors.push(`${prefix}有不認得的欄位：${key}`);
  }
  for (const def of defs) {
    const value = data[def.id];
    if (value === undefined || value === null || value === "") {
      if (def.required && !def.hidden) errors.push(`${prefix}「${def.label}」必填`);
      continue;
    }
    if (def.type === "group") {
      if (!Array.isArray(value)) {
        errors.push(`${prefix}「${def.label}」格式不正確`);
        continue;
      }
      out[def.id] = value.map((row, i) => {
        if (!row || typeof row !== "object") {
          errors.push(`「${def.label}」第 ${i + 1} 列格式不正確`);
          return {};
        }
        const clean = validateFlat(def.fields, row, refExists, errors, `「${def.label}」第 ${i + 1} 列的`);
        const rowId = typeof row._row === "string" && /^row_[0-9a-zA-Z_]+$/.test(row._row) ? row._row : newId("row");
        return { _row: rowId, ...clean };
      });
      continue;
    }
    const v = validateValue(def, value, refExists, errors, prefix);
    if (v !== undefined) out[def.id] = v;
  }
  for (const def of defs) {
    if (def.type !== "group" || def.hidden) continue;
    const rows = out[def.id] || [];
    const min = def.min_rows ?? 0;
    if (rows.length < min && !errors.some((e) => e.includes(`「${def.label}」必填`))) {
      errors.push(`「${def.label}」至少要有 ${min} 列`);
    }
  }
  return out;
}

export function validateRecordData(defs, data, refExists) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) return { errors: ["紀錄資料格式錯誤"], data: {} };
  const clean = validateFlat(defs, data, refExists, errors, "");
  return { errors, data: clean };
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
