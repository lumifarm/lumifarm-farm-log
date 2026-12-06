import { env } from "cloudflare:workers";
import { handleApi } from "../src/api/router.js";

export const MEMBER_A = { id: "m_a", email: "a@example.com", display_name: "測試甲" };
export const MEMBER_B = { id: "m_b", email: "b@example.com", display_name: "測試乙" };

export async function seedMembers() {
  for (const m of [MEMBER_A, MEMBER_B]) {
    await env.DB.prepare("INSERT OR IGNORE INTO members (id, email, display_name) VALUES (?, ?, ?)").bind(m.id, m.email, m.display_name).run();
  }
}

export function req(path, { jwt, method = "GET", body, form } = {}) {
  const headers = new Headers();
  if (jwt) headers.set("Cf-Access-Jwt-Assertion", jwt);
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers.set("content-type", "application/json");
    payload = JSON.stringify(body);
  }
  return new Request(`https://log.lumifarm.org${path}`, { method, headers, body: payload });
}

export const asA = { verify: async () => ({ email: "a@example.com" }) };
export const asB = { verify: async () => ({ email: "b@example.com" }) };

export async function call(path, opts = {}, who = asA) {
  const res = await handleApi(req(path, { jwt: "test", ...opts }), env, who);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, res };
}
