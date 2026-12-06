import { json } from "../lib/http.js";
import { loadAllLists } from "./lists.js";
import { loadTypes } from "./types.js";

async function bootstrap({ env, user }) {
  const { results: members } = await env.DB.prepare("SELECT id, display_name, active FROM members ORDER BY display_name").all();
  return json({ me: user, members, ...(await loadAllLists(env.DB)), record_types: await loadTypes(env.DB) });
}

export const bootstrapRoutes = [
  ["GET", "/api/me", async ({ user }) => json(user)],
  ["GET", "/api/bootstrap", bootstrap],
];
