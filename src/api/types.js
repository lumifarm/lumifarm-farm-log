import { HttpError, json } from "../lib/http.js";
import { newId } from "../lib/ids.js";
import { readJson } from "../lib/body.js";
import { validateTypeDefs } from "../lib/fields.js";

const PLOT_MODES = ["none", "single", "multi"];

export function parseType(row) {
  const { fields_json, ...rest } = row;
  return { ...rest, fields: JSON.parse(fields_json) };
}

export async function loadTypes(db) {
  const { results } = await db.prepare("SELECT * FROM record_types ORDER BY sort, name").all();
  return results.map(parseType);
}

export async function loadType(db, id) {
  const row = await db.prepare("SELECT * FROM record_types WHERE id = ?").bind(id).first();
  return row ? parseType(row) : null;
}

function checkMeta(body) {
  if (typeof body.name !== "string" || !body.name.trim()) throw new HttpError(400, "invalid", "類型名稱不能空白");
  if (!PLOT_MODES.includes(body.plot_mode)) throw new HttpError(400, "invalid", "區塊設定不正確");
  if (body.icon !== undefined && typeof body.icon !== "string") throw new HttpError(400, "invalid", "圖示格式錯誤");
  if (body.sort !== undefined && !Number.isInteger(body.sort)) throw new HttpError(400, "invalid", "排序格式錯誤");
  if (body.active !== undefined && body.active !== 0 && body.active !== 1) throw new HttpError(400, "invalid", "啟用狀態格式錯誤");
}

function referencesPlots(fields) {
  return (fields || []).some((d) => (d?.type === "ref" && d.ref === "plots") || (d?.type === "group" && referencesPlots(d.fields)));
}

// A record's own plots and plots named inside its data must never mix:
// a type that names plots in its fields does not also ask for record-level plots.
function checkPlotMode(body) {
  if (body.plot_mode !== "none" && Array.isArray(body.fields) && referencesPlots(body.fields)) {
    throw new HttpError(400, "invalid", "欄位裡已經有「區塊」時，紀錄本身不能再選區塊（區塊設定請選「不需要」）");
  }
}

function checkFields(next, prev) {
  const errors = validateTypeDefs(next, prev);
  if (errors.length) throw new HttpError(400, "invalid_fields", errors.join("、"));
}

async function createType({ env, request }) {
  const body = await readJson(request);
  checkMeta(body);
  if (typeof body.key !== "string" || !/^[a-z][a-z0-9_]{1,30}$/.test(body.key)) throw new HttpError(400, "invalid", "類型代碼格式錯誤");
  if (await env.DB.prepare("SELECT 1 FROM record_types WHERE key = ?").bind(body.key).first()) {
    throw new HttpError(400, "invalid", "類型代碼已經存在");
  }
  checkFields(body.fields, null);
  checkPlotMode(body);
  const id = newId("rt");
  await env.DB.prepare(
    "INSERT INTO record_types (id, key, name, icon, plot_mode, sort, active, fields_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, body.key, body.name.trim(), body.icon ?? "", body.plot_mode, body.sort ?? 100, body.active ?? 1, JSON.stringify(body.fields), new Date().toISOString()).run();
  return json(await loadType(env.DB, id), 201);
}

async function updateType({ env, params, request }) {
  const prev = await loadType(env.DB, params.id);
  if (!prev) throw new HttpError(404, "not_found", "找不到這個類型");
  const body = await readJson(request);
  checkMeta(body);
  checkFields(body.fields, prev.fields);
  checkPlotMode(body);
  if (body.plot_mode !== prev.plot_mode && await env.DB.prepare("SELECT 1 FROM records WHERE type_id = ? LIMIT 1").bind(params.id).first()) {
    throw new HttpError(400, "invalid", "這個類型已經有紀錄，區塊設定不能修改");
  }
  await env.DB.prepare(
    "UPDATE record_types SET name = ?, icon = ?, plot_mode = ?, sort = ?, active = ?, fields_json = ?, updated_at = ? WHERE id = ?",
  ).bind(body.name.trim(), body.icon ?? prev.icon, body.plot_mode, body.sort ?? prev.sort, body.active ?? prev.active, JSON.stringify(body.fields), new Date().toISOString(), params.id).run();
  return json(await loadType(env.DB, params.id));
}

export const typeRoutes = [
  ["POST", "/api/record-types", createType],
  ["PUT", "/api/record-types/:id", updateType],
];
