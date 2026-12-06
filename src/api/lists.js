import { HttpError, json } from "../lib/http.js";
import { newId } from "../lib/ids.js";
import { readJson } from "../lib/body.js";
import { REF_KINDS } from "../lib/fields.js";

const LISTS = {
  plots: { prefix: "plot", cols: { name: "string", area_m2: "number", notes: "string", active: "flag", sort: "int" } },
  machines: { prefix: "mach", cols: { name: "string", kind: "string", notes: "string", active: "flag", sort: "int" } },
  crops: { prefix: "crop", cols: { name: "string", variety: "string", active: "flag", sort: "int" } },
  materials: { prefix: "mat", cols: { name: "string", kind: "string", default_unit: "string", active: "flag", sort: "int" } },
  sites: { prefix: "site", cols: { name: "string", notes: "string", active: "flag", sort: "int" } },
};

// Sites (場域) are a record-level choice, not something custom fields can reference.
export const LIST_KINDS = [...REF_KINDS, "sites"];

function listDef(kind) {
  if (!LIST_KINDS.includes(kind)) throw new HttpError(404, "not_found", "找不到這個清單");
  return LISTS[kind];
}

function pickColumns(def, body) {
  const out = {};
  for (const [col, kind] of Object.entries(def.cols)) {
    if (!(col in body)) continue;
    const v = body[col];
    if (v === null && col !== "name") { out[col] = null; continue; }
    const ok =
      (kind === "string" && typeof v === "string") ||
      (kind === "number" && typeof v === "number" && Number.isFinite(v)) ||
      (kind === "int" && Number.isInteger(v)) ||
      (kind === "flag" && (v === 0 || v === 1));
    if (!ok) throw new HttpError(400, "invalid", `欄位 ${col} 格式錯誤`);
    out[col] = kind === "string" ? v.trim() : v;
  }
  if ("name" in out && !out.name) throw new HttpError(400, "invalid", "名稱不能空白");
  return out;
}

export async function loadAllLists(db) {
  const out = {};
  for (const kind of LIST_KINDS) {
    const { results } = await db.prepare(`SELECT * FROM ${kind} ORDER BY sort, name`).all();
    out[kind] = results;
  }
  return out;
}

export async function refExistsLoader(db) {
  const sets = {};
  for (const kind of LIST_KINDS) {
    const { results } = await db.prepare(`SELECT id FROM ${kind}`).all();
    sets[kind] = new Set(results.map((r) => r.id));
  }
  return (kind, id) => Boolean(sets[kind]?.has(id));
}

async function createItem({ env, params, request }) {
  const def = listDef(params.kind);
  const cols = pickColumns(def, await readJson(request));
  if (!cols.name) throw new HttpError(400, "invalid", "名稱不能空白");
  const id = newId(def.prefix);
  const keys = Object.keys(cols);
  await env.DB.prepare(`INSERT INTO ${params.kind} (id, ${keys.join(", ")}) VALUES (?, ${keys.map(() => "?").join(", ")})`)
    .bind(id, ...keys.map((k) => cols[k])).run();
  return json(await env.DB.prepare(`SELECT * FROM ${params.kind} WHERE id = ?`).bind(id).first(), 201);
}

async function updateItem({ env, params, request }) {
  const def = listDef(params.kind);
  const cols = pickColumns(def, await readJson(request));
  const existing = await env.DB.prepare(`SELECT id FROM ${params.kind} WHERE id = ?`).bind(params.id).first();
  if (!existing) throw new HttpError(404, "not_found", "找不到這個項目");
  const keys = Object.keys(cols);
  if (keys.length) {
    await env.DB.prepare(`UPDATE ${params.kind} SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
      .bind(...keys.map((k) => cols[k]), params.id).run();
  }
  return json(await env.DB.prepare(`SELECT * FROM ${params.kind} WHERE id = ?`).bind(params.id).first());
}

export const listRoutes = [
  ["POST", "/api/lists/:kind", createItem],
  ["PUT", "/api/lists/:kind/:id", updateItem],
];
