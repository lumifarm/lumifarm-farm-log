import { HttpError, json } from "../lib/http.js";
import { monthlyPersonHours, numericPoints, maintenanceDue } from "../lib/stats.js";
import { listNumericPaths } from "../lib/fields.js";
import { todayInTaipei } from "../../public/js/lib/time.js";
import { loadRecords, isValidDate } from "./records.js";
import { loadType, loadTypes } from "./types.js";

export function rangeFrom(url) {
  const from = url.searchParams.get("from") || undefined;
  const to = url.searchParams.get("to") || undefined;
  for (const d of [from, to]) if (d && !isValidDate(d)) throw new HttpError(400, "invalid", "日期格式不正確");
  return { from, to, site: url.searchParams.get("site") || undefined };
}

async function personHoursRoute({ env, url }) {
  const records = await loadRecords(env.DB, rangeFrom(url));
  return json(monthlyPersonHours(records, { membersOnly: url.searchParams.get("members_only") === "1" }));
}

async function seriesRoute({ env, url }) {
  const type = await loadType(env.DB, url.searchParams.get("type") || "");
  if (!type) throw new HttpError(404, "not_found", "找不到這個類型");
  const path = url.searchParams.get("path") || "";
  if (!listNumericPaths(type.fields).some((p) => p.path === path)) throw new HttpError(400, "invalid", "這個欄位不是數值欄位");
  const records = await loadRecords(env.DB, { ...rangeFrom(url), type: type.id });
  return json({ points: numericPoints(records, path, type.fields) });
}

async function maintenanceRoute({ env }) {
  const types = await loadTypes(env.DB);
  const maint = types.find((t) => t.key === "maintenance");
  if (!maint) return json([]);
  const records = await loadRecords(env.DB, { type: maint.id });
  const { results: machines } = await env.DB.prepare("SELECT id, active FROM machines").all();
  return json(maintenanceDue(records, machines, todayInTaipei()));
}

export const statsRoutes = [
  ["GET", "/api/stats/person-hours", personHoursRoute],
  ["GET", "/api/stats/series", seriesRoute],
  ["GET", "/api/stats/maintenance-due", maintenanceRoute],
];
