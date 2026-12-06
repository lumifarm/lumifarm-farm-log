import { HttpError, json } from "../lib/http.js";
import { newId } from "../lib/ids.js";
import { readJson } from "../lib/body.js";
import { validateRecordData } from "../lib/fields.js";
import { refExistsLoader } from "./lists.js";
import { loadType } from "./types.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export function isValidDate(s) {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function bad(message) {
  return new HttpError(400, "invalid", message);
}

function collectGroupPlots(type, data) {
  const out = [];
  for (const def of type.fields) {
    if (def.type === "ref" && def.ref === "plots" && typeof data[def.id] === "string") out.push(data[def.id]);
    if (def.type === "group") {
      const plotSubs = (def.fields || []).filter((f) => f.type === "ref" && f.ref === "plots");
      for (const row of data[def.id] || []) for (const f of plotSubs) if (typeof row[f.id] === "string") out.push(row[f.id]);
    }
  }
  return out;
}

async function validatePayload(db, type, body) {
  if (!isValidDate(body.date)) throw bad("日期格式不正確");
  const startTime = body.start_time ?? null;
  if (startTime !== null && (typeof startTime !== "string" || !TIME_RE.test(startTime))) throw bad("開始時間格式不正確");
  const dur = body.duration_min;
  if (!Number.isInteger(dur) || dur < 0 || dur > 1440 || dur % 15 !== 0) throw bad("工時必須是 0 到 24 小時之間，以 15 分鐘為單位");
  const helpers = body.helper_count ?? 0;
  if (!Number.isInteger(helpers) || helpers < 0 || helpers > 500) throw bad("其他幫忙人數格式不正確");
  const notes = body.notes ?? "";
  if (typeof notes !== "string" || notes.length > 5000) throw bad("備註格式不正確");

  const memberIds = body.member_ids;
  if (!Array.isArray(memberIds) || memberIds.length === 0) throw bad("至少要選一位參與成員");
  const uniqueMembers = [...new Set(memberIds)];
  const { results: memberRows } = await db.prepare("SELECT id FROM members WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(uniqueMembers)).all();
  if (memberRows.length !== uniqueMembers.length) throw bad("參與成員不正確");

  const plotIds = body.plot_ids ?? [];
  if (!Array.isArray(plotIds)) throw bad("區塊格式不正確");
  const uniquePlots = [...new Set(plotIds)];
  if (type.plot_mode === "none" && uniquePlots.length > 0) throw bad("這個類型不需要選區塊");
  if (type.plot_mode === "single" && uniquePlots.length !== 1) throw bad("請選一個區塊");
  if (type.plot_mode === "multi" && uniquePlots.length === 0) throw bad("至少要選一個區塊");

  const refExists = await refExistsLoader(db);
  const siteId = body.site_id ?? null;
  if (siteId !== null && (typeof siteId !== "string" || !refExists("sites", siteId))) throw bad("選到的場域不存在");
  for (const p of uniquePlots) if (!refExists("plots", p)) throw bad("選到的區塊不存在");

  const { errors, data } = validateRecordData(type.fields, body.data ?? {}, refExists);
  if (errors.length) throw new HttpError(400, "invalid_data", errors.join("、"));

  const allPlots = [...new Set([...uniquePlots, ...collectGroupPlots(type, data)])];
  return {
    date: body.date, site_id: siteId, start_time: startTime, duration_min: dur, helper_count: helpers, notes,
    member_ids: uniqueMembers, plot_ids: uniquePlots, all_plot_ids: allPlots, data,
  };
}

function linkStatements(db, recordId, v) {
  return [
    db.prepare("DELETE FROM record_members WHERE record_id = ?").bind(recordId),
    db.prepare("DELETE FROM record_plots WHERE record_id = ?").bind(recordId),
    ...v.member_ids.map((m) => db.prepare("INSERT INTO record_members (record_id, member_id) VALUES (?, ?)").bind(recordId, m)),
    ...v.all_plot_ids.map((p) => db.prepare("INSERT INTO record_plots (record_id, plot_id) VALUES (?, ?)").bind(recordId, p)),
  ];
}

function buildWhere(filter) {
  const where = [];
  const binds = [];
  if (!filter.includeDeleted) where.push("r.deleted_at IS NULL");
  if (filter.ids) { where.push("r.id IN (SELECT value FROM json_each(?))"); binds.push(JSON.stringify(filter.ids)); }
  if (filter.from) { where.push("r.date >= ?"); binds.push(filter.from); }
  if (filter.to) { where.push("r.date <= ?"); binds.push(filter.to); }
  if (filter.type) { where.push("r.type_id = ?"); binds.push(filter.type); }
  if (filter.site) { where.push("r.site_id = ?"); binds.push(filter.site); }
  if (filter.plot) { where.push("EXISTS (SELECT 1 FROM record_plots rp WHERE rp.record_id = r.id AND rp.plot_id = ?)"); binds.push(filter.plot); }
  if (filter.member) { where.push("EXISTS (SELECT 1 FROM record_members rm WHERE rm.record_id = r.id AND rm.member_id = ?)"); binds.push(filter.member); }
  if (filter.before) {
    const [d, c, id] = filter.before.split("|");
    where.push("(r.date < ? OR (r.date = ? AND (r.created_at < ? OR (r.created_at = ? AND r.id < ?))))");
    binds.push(d, d, c, c, id);
  }
  return { sql: where.length ? `WHERE ${where.join(" AND ")}` : "", binds };
}

async function hydrate(db, rows) {
  if (rows.length === 0) return [];
  const ids = JSON.stringify(rows.map((r) => r.id));
  const [members, plots, photos] = await Promise.all([
    db.prepare("SELECT record_id, member_id FROM record_members WHERE record_id IN (SELECT value FROM json_each(?)) ORDER BY member_id").bind(ids).all(),
    db.prepare("SELECT record_id, plot_id FROM record_plots WHERE record_id IN (SELECT value FROM json_each(?)) ORDER BY plot_id").bind(ids).all(),
    db.prepare("SELECT id, record_id, width, height, taken_at FROM photos WHERE deleted_at IS NULL AND record_id IN (SELECT value FROM json_each(?)) ORDER BY created_at").bind(ids).all(),
  ]);
  const group = (list, key, val) => {
    const m = new Map();
    for (const row of list.results) {
      if (!m.has(row[key])) m.set(row[key], []);
      m.get(row[key]).push(val(row));
    }
    return m;
  };
  const mm = group(members, "record_id", (r) => r.member_id);
  const pm = group(plots, "record_id", (r) => r.plot_id);
  const ph = group(photos, "record_id", ({ id, width, height, taken_at }) => ({ id, width, height, taken_at }));
  return rows.map((r) => {
    const { data_json, _plot_mode, ...rest } = r;
    const linked = pm.get(r.id) || [];
    return {
      ...rest,
      member_ids: mm.get(r.id) || [],
      plot_ids: _plot_mode === "none" ? [] : linked,
      all_plot_ids: linked,
      data: JSON.parse(data_json),
      photos: ph.get(r.id) || [],
    };
  });
}

export async function loadRecords(db, filter = {}) {
  const { sql, binds } = buildWhere(filter);
  const limit = filter.limit ? `LIMIT ${Number(filter.limit)}` : "";
  const { results } = await db.prepare(
    `SELECT r.*, t.plot_mode AS _plot_mode FROM records r JOIN record_types t ON t.id = r.type_id ${sql} ORDER BY r.date DESC, r.created_at DESC, r.id DESC ${limit}`,
  ).bind(...binds).all();
  const records = await hydrate(db, results);
  return records.map(({ deleted_at, ...rest }) => (filter.includeDeleted ? { ...rest, deleted_at } : rest));
}

async function loadRecord(db, id) {
  const [rec] = await loadRecords(db, { ids: [id] });
  if (!rec) throw new HttpError(404, "not_found", "找不到這筆紀錄");
  return rec;
}

async function activeType(db, typeId) {
  const type = typeof typeId === "string" ? await loadType(db, typeId) : null;
  if (!type) throw bad("紀錄類型不存在");
  return type;
}

async function createRecord({ env, request, user }) {
  const body = await readJson(request);
  const type = await activeType(env.DB, body.type_id);
  if (!type.active) throw bad("這個紀錄類型已停用");
  const v = await validatePayload(env.DB, type, body);
  const id = newId("rec");
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO records (id, type_id, date, site_id, start_time, duration_min, helper_count, notes, data_json, created_by, created_at, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, type.id, v.date, v.site_id, v.start_time, v.duration_min, v.helper_count, v.notes, JSON.stringify(v.data), user.id, now, user.id, now),
    ...linkStatements(env.DB, id, v),
  ]);
  return json(await loadRecord(env.DB, id), 201);
}

function revisionStatement(db, snapshot, userId, now) {
  return db.prepare("INSERT INTO record_revisions (id, record_id, snapshot_json, changed_by, changed_at) VALUES (?, ?, ?, ?, ?)")
    .bind(newId("rev"), snapshot.id, JSON.stringify(snapshot), userId, now);
}

async function updateRecord({ env, params, request, user }) {
  const current = await loadRecord(env.DB, params.id);
  const body = await readJson(request);
  if (body.type_id !== undefined && body.type_id !== current.type_id) throw bad("紀錄類型不能修改");
  if (body.updated_at !== current.updated_at) {
    throw new HttpError(409, "conflict", "這筆紀錄剛被修改過，請重新整理");
  }
  const type = await activeType(env.DB, current.type_id);
  const v = await validatePayload(env.DB, type, body);
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE records SET date = ?, site_id = ?, start_time = ?, duration_min = ?, helper_count = ?, notes = ?, data_json = ?, updated_by = ?, updated_at = ? WHERE id = ? AND updated_at = ? AND deleted_at IS NULL",
      ).bind(v.date, v.site_id, v.start_time, v.duration_min, v.helper_count, v.notes, JSON.stringify(v.data), user.id, now, params.id, current.updated_at),
      // If the UPDATE matched nothing (someone saved in between), snapshot_json becomes NULL,
      // the NOT NULL constraint fails and the whole batch rolls back.
      env.DB.prepare(
        "INSERT INTO record_revisions (id, record_id, snapshot_json, changed_by, changed_at) VALUES (?, ?, CASE WHEN changes() = 1 THEN ? ELSE NULL END, ?, ?)",
      ).bind(newId("rev"), params.id, JSON.stringify(current), user.id, now),
      ...linkStatements(env.DB, params.id, v),
    ]);
  } catch (err) {
    if (String(err?.message || err).includes("NOT NULL")) {
      throw new HttpError(409, "conflict", "這筆紀錄剛被修改過，請重新整理");
    }
    throw err;
  }
  return json(await loadRecord(env.DB, params.id));
}

async function deleteRecord({ env, params, user }) {
  const current = await loadRecord(env.DB, params.id);
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE records SET deleted_at = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(now, user.id, now, params.id),
    revisionStatement(env.DB, current, user.id, now),
  ]);
  return new Response(null, { status: 204 });
}

async function getRecord({ env, params }) {
  return json(await loadRecord(env.DB, params.id));
}

async function listRecords({ env, url }) {
  const q = url.searchParams;
  const limit = Math.min(Math.max(parseInt(q.get("limit") || DEFAULT_LIMIT, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
  for (const k of ["from", "to"]) if (q.get(k) && !isValidDate(q.get(k))) throw bad("日期格式不正確");
  const before = q.get("before");
  if (before && before.split("|").length !== 3) throw bad("分頁參數不正確");
  const records = await loadRecords(env.DB, {
    from: q.get("from") || undefined, to: q.get("to") || undefined, type: q.get("type") || undefined, site: q.get("site") || undefined,
    plot: q.get("plot") || undefined, member: q.get("member") || undefined, before: before || undefined, limit: limit + 1,
  });
  const page = records.slice(0, limit);
  const last = page[page.length - 1];
  const next = records.length > limit ? `${last.date}|${last.created_at}|${last.id}` : null;
  return json({ records: page, next });
}

async function listRevisions({ env, params }) {
  const { results } = await env.DB.prepare(
    "SELECT id, changed_by, changed_at, snapshot_json FROM record_revisions WHERE record_id = ? ORDER BY changed_at DESC, id DESC",
  ).bind(params.id).all();
  return json(results.map(({ snapshot_json, ...r }) => ({ ...r, snapshot: JSON.parse(snapshot_json) })));
}

export const recordRoutes = [
  ["GET", "/api/records", listRecords],
  ["POST", "/api/records", createRecord],
  ["GET", "/api/records/:id", getRecord],
  ["PUT", "/api/records/:id", updateRecord],
  ["DELETE", "/api/records/:id", deleteRecord],
  ["GET", "/api/records/:id/revisions", listRevisions],
];
