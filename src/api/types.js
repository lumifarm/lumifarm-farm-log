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
  await env.DB.prepare(
    "UPDATE record_types SET name = ?, icon = ?, plot_mode = ?, sort = ?, active = ?, fields_json = ?, updated_at = ? WHERE id = ?",
  ).bind(body.name.trim(), body.icon ?? prev.icon, body.plot_mode, body.sort ?? prev.sort, body.active ?? prev.active, JSON.stringify(body.fields), new Date().toISOString(), params.id).run();
  return json(await loadType(env.DB, params.id));
}

export const typeRoutes = [
  ["POST", "/api/record-types", createType],
  ["PUT", "/api/record-types/:id", updateType],
];
