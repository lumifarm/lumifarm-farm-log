import { env } from "cloudflare:workers";
import { handleApi } from "../src/api/router.js";

export const MEMBER_A = { id: "m_a", email: "a@example.com", display_name: "測試甲" };
export const MEMBER_B = { id: "m_b", email: "b@example.com", display_name: "測試乙" };

export async function seedMembers() {
  for (const m of [MEMBER_A, MEMBER_B]) {
    // Test members have already read the first-login guide; test/guide.test.js covers members who haven't.
    await env.DB.prepare("INSERT OR IGNORE INTO members (id, email, display_name, guide_ack_at) VALUES (?, ?, ?, '2026-01-01T00:00:00.000Z')").bind(m.id, m.email, m.display_name).run();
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

export async function seedLists() {
  const rows = [
    ["plots", "plot_e", "東區"], ["plots", "plot_w", "西區"],
    ["crops", "crop_sp", "地瓜葉"], ["crops", "crop_eg", "茄子"],
    ["machines", "mach_mower", "割草機"], ["materials", "mat_compost", "堆肥"],
  ];
  for (const [table, id, name] of rows) {
    await env.DB.prepare(`INSERT OR IGNORE INTO ${table} (id, name) VALUES (?, ?)`).bind(id, name).run();
  }
}

export function weeding(overrides = {}) {
  return {
    type_id: "rt_weeding", date: "2026-12-06", start_time: "08:30", duration_min: 120, helper_count: 0,
    member_ids: ["m_a", "m_b"], plot_ids: ["plot_e"], notes: "", data: { f_method: "人工" }, ...overrides,
  };
}

export function harvest(overrides = {}) {
  return {
    type_id: "rt_harvest", date: "2026-12-06", start_time: null, duration_min: 90, helper_count: 0,
    member_ids: ["m_a"], plot_ids: [], notes: "",
    data: { f_items: [
      { f_crop: "crop_sp", f_plot: "plot_e", f_weight: { value: 2.3 } },
      { f_crop: "crop_eg", f_plot: "plot_w", f_weight: { value: 1.1 } },
    ] },
    ...overrides,
  };
}
