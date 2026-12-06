import { json } from "../lib/http.js";
import { loadAllLists } from "./lists.js";
import { loadTypes } from "./types.js";

async function bootstrap({ env, user }) {
  const { results: members } = await env.DB.prepare("SELECT id, display_name, active FROM members ORDER BY display_name").all();
  return json({ me: user, members, ...(await loadAllLists(env.DB)), record_types: await loadTypes(env.DB) });
}

async function confirmGuide({ env, user }) {
  // Keep the first confirmation time if the button is pressed again.
  await env.DB.prepare("UPDATE members SET guide_ack_at = COALESCE(guide_ack_at, ?) WHERE id = ?").bind(new Date().toISOString(), user.id).run();
  return json(await env.DB.prepare("SELECT id, email, display_name, guide_ack_at FROM members WHERE id = ?").bind(user.id).first());
}

export const GUIDE_PATH = "/api/me/guide";

export const bootstrapRoutes = [
  ["GET", "/api/me", async ({ user }) => json(user)],
  ["POST", GUIDE_PATH, confirmGuide],
  ["GET", "/api/bootstrap", bootstrap],
];
