import { HttpError } from "./http.js";

export async function readJson(request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not object");
    return body;
  } catch {
    throw new HttpError(400, "invalid_json", "資料格式錯誤");
  }
}
