import { authenticate } from "../lib/auth.js";
import { HttpError, errorResponse } from "../lib/http.js";
import { bootstrapRoutes, GUIDE_PATH } from "./bootstrap.js";
import { listRoutes } from "./lists.js";
import { typeRoutes } from "./types.js";
import { recordRoutes } from "./records.js";
import { photoRoutes } from "./photos.js";
import { statsRoutes } from "./stats.js";
import { exportRoutes } from "./export.js";

const ROUTES = [...bootstrapRoutes, ...listRoutes, ...typeRoutes, ...recordRoutes, ...photoRoutes, ...statsRoutes, ...exportRoutes].map(([method, pattern, handler]) => {
  const keys = [];
  const re = new RegExp(
    "^" + pattern.replace(/:([a-z_]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "/?$",
  );
  return { method, re, keys, handler };
});

export async function handleApi(request, env, deps = {}) {
  try {
    const user = await authenticate(request, env, deps);
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      const site = request.headers.get("sec-fetch-site");
      const origin = request.headers.get("origin");
      if ((site && site !== "same-origin") || (origin && origin !== url.origin)) {
        throw new HttpError(403, "cross_site", "不接受從其他網站送來的請求");
      }
    }
    const writes = request.method !== "GET" && request.method !== "HEAD";
    if (writes && !user.guide_ack_at && url.pathname !== GUIDE_PATH) {
      throw new HttpError(403, "guide_required", "請先看完填寫說明並按「我看完了，開始使用」");
    }
    let pathMatched = false;
    for (const r of ROUTES) {
      const m = url.pathname.match(r.re);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== request.method) continue;
      let params;
      try {
        params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      } catch {
        throw new HttpError(404, "not_found", "找不到這個項目");
      }
      return await r.handler({ request, env, url, params, user, deps });
    }
    if (pathMatched) throw new HttpError(405, "method_not_allowed", "不支援這個操作");
    throw new HttpError(404, "not_found", "找不到這個項目");
  } catch (err) {
    return errorResponse(err);
  }
}
