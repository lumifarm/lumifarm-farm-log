import { dumpAllTables } from "../../src/lib/dump.js";
import { todayInTaipei } from "../../public/js/lib/time.js";
import { keysToDelete } from "./retention.js";

async function listAll(bucket, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

export async function runBackup(env, now = new Date()) {
  const today = todayInTaipei(now);
  const body = JSON.stringify(await dumpAllTables(env.DB));
  const meta = { httpMetadata: { contentType: "application/json" } };
  await env.PHOTOS.put(`backups/daily/${today}.json`, body, meta);
  if (today.endsWith("-01")) await env.PHOTOS.put(`backups/monthly/${today.slice(0, 7)}.json`, body, meta);
  const expired = keysToDelete(await listAll(env.PHOTOS, "backups/daily/"), today);
  if (expired.length) await env.PHOTOS.delete(expired);
  return { today, deleted: expired.length };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runBackup(env));
  },
};
