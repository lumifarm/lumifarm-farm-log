import { createRemoteJWKSet, jwtVerify } from "jose";
import { HttpError } from "./http.js";

const jwksCache = new Map();

export async function verifyAccessJwt(token, env) {
  const team = env.ACCESS_TEAM_DOMAIN;
  if (!team || !env.ACCESS_AUD) throw new Error("Cloudflare Access is not configured");
  let jwks = jwksCache.get(team);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
    jwksCache.set(team, jwks);
  }
  const { payload } = await jwtVerify(token, jwks, { issuer: `https://${team}`, audience: env.ACCESS_AUD });
  if (typeof payload.email !== "string") throw new Error("token has no email");
  return { email: payload.email };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export async function authenticate(request, env, { verify = verifyAccessJwt } = {}) {
  const host = new URL(request.url).hostname;
  let email;
  if (env.DEV_AUTH_EMAIL && LOCAL_HOSTS.has(host)) {
    email = env.DEV_AUTH_EMAIL;
  } else {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) throw new HttpError(401, "unauthenticated", "請先登入");
    try {
      ({ email } = await verify(token, env));
    } catch {
      throw new HttpError(401, "unauthenticated", "登入已失效，請重新登入");
    }
  }
  const member = await env.DB.prepare(
    "SELECT id, email, display_name, guide_ack_at FROM members WHERE lower(email) = lower(?) AND active = 1",
  ).bind(email).first();
  if (!member) throw new HttpError(403, "forbidden", "這個帳號沒有使用權限");
  return member;
}
