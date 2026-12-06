import { HttpError } from "./http.js";

export async function readJson(request) {
  // Requiring application/json keeps simple cross-site form posts out (they can't set this type).
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") throw new HttpError(415, "unsupported_media_type", "資料格式必須是 JSON");
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not object");
    return body;
  } catch {
    throw new HttpError(400, "invalid_json", "資料格式錯誤");
  }
}
