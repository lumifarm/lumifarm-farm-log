import { HttpError, json } from "../lib/http.js";
import { recordsToCsv } from "../lib/csv.js";
import { dumpAllTables } from "../lib/dump.js";
import { loadRecords } from "./records.js";
import { loadType } from "./types.js";
import { loadAllLists } from "./lists.js";
import { rangeFrom } from "./stats.js";

async function csvRoute({ env, url }) {
  const type = await loadType(env.DB, url.searchParams.get("type") || "");
  if (!type) throw new HttpError(404, "not_found", "找不到這個類型");
  const range = rangeFrom(url);
  const records = (await loadRecords(env.DB, { ...range, type: type.id })).reverse();
  const lists = await loadAllLists(env.DB);
  const { results: members } = await env.DB.prepare("SELECT id, display_name FROM members").all();
  const toMap = (rows) => new Map(rows.map((r) => [r.id, r.name ?? r.display_name]));
  const lookups = { members: toMap(members), plots: toMap(lists.plots), machines: toMap(lists.machines), crops: toMap(lists.crops), materials: toMap(lists.materials), sites: toMap(lists.sites) };
  const name = `${type.key}_${range.from ?? "all"}_${range.to ?? "all"}.csv`;
  return new Response(recordsToCsv(type, records, lookups), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "x-content-type-options": "nosniff" },
  });
}

async function fullRoute({ env }) {
  return json(await dumpAllTables(env.DB));
}

export const exportRoutes = [
  ["GET", "/api/export/csv", csvRoute],
  ["GET", "/api/export/full", fullRoute],
];
