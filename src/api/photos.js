import { HttpError, json } from "../lib/http.js";
import { newId } from "../lib/ids.js";

const MAX_FULL = 10 * 1024 * 1024;
const MAX_THUMB = 1024 * 1024;
const MAX_PER_RECORD = 20;

async function readJpeg(form, name, max) {
  const file = form.get(name);
  if (!file || typeof file === "string") throw new HttpError(400, "invalid", "缺少照片檔案");
  if (file.size > max) throw new HttpError(413, "too_large", "照片檔案太大");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new HttpError(400, "not_jpeg", "照片必須是 JPEG 格式");
  }
  return bytes;
}

function readDimension(form, name) {
  const n = Number(form.get(name));
  if (!Number.isInteger(n) || n <= 0 || n > 20000) throw new HttpError(400, "invalid", "照片尺寸格式錯誤");
  return n;
}

async function uploadPhoto({ env, params, request }) {
  const record = await env.DB.prepare("SELECT id FROM records WHERE id = ? AND deleted_at IS NULL").bind(params.id).first();
  if (!record) throw new HttpError(404, "not_found", "找不到這筆紀錄");
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new HttpError(400, "invalid", "上傳格式錯誤");
  }
  const full = await readJpeg(form, "full", MAX_FULL);
  const thumb = await readJpeg(form, "thumb", MAX_THUMB);
  const width = readDimension(form, "width");
  const height = readDimension(form, "height");
  const takenRaw = form.get("taken_at");
  const taken_at = typeof takenRaw === "string" && !Number.isNaN(Date.parse(takenRaw)) ? new Date(takenRaw).toISOString() : null;

  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM photos WHERE record_id = ? AND deleted_at IS NULL").bind(params.id).first();
  if (n >= MAX_PER_RECORD) throw new HttpError(400, "too_many_photos", `每筆紀錄最多 ${MAX_PER_RECORD} 張照片`);

  const id = newId("ph");
  const r2_key = `photos/${params.id}/${id}.jpg`;
  const thumb_key = `photos/${params.id}/${id}_thumb.jpg`;
  const meta = { httpMetadata: { contentType: "image/jpeg" } };
  await env.PHOTOS.put(r2_key, full, meta);
  await env.PHOTOS.put(thumb_key, thumb, meta);
  await env.DB.prepare(
    "INSERT INTO photos (id, record_id, r2_key, thumb_key, width, height, taken_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, params.id, r2_key, thumb_key, width, height, taken_at, new Date().toISOString()).run();
  return json({ id, width, height, taken_at }, 201);
}

async function getPhoto({ env, params, url }) {
  const includeDeleted = url.searchParams.get("include_deleted") === "1";
  const row = await env.DB.prepare(
    `SELECT r2_key, thumb_key FROM photos WHERE id = ?${includeDeleted ? "" : " AND deleted_at IS NULL"}`,
  ).bind(params.id).first();
  if (!row) throw new HttpError(404, "not_found", "找不到這張照片");
  const key = url.searchParams.get("size") === "full" ? row.r2_key : row.thumb_key;
  const obj = await env.PHOTOS.get(key);
  if (!obj) throw new HttpError(404, "not_found", "找不到這張照片");
  return new Response(obj.body, {
    headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}

async function deletePhoto({ env, params }) {
  const res = await env.DB.prepare("UPDATE photos SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL")
    .bind(new Date().toISOString(), params.id).run();
  if (res.meta.changes !== 1) throw new HttpError(404, "not_found", "找不到這張照片");
  return new Response(null, { status: 204 });
}

export const photoRoutes = [
  ["POST", "/api/records/:id/photos", uploadPhoto],
  ["GET", "/api/photos/:id", getPhoto],
  ["DELETE", "/api/photos/:id", deletePhoto],
];
