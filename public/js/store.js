import { api } from "./api.js";

export const store = { boot: null };

export async function loadBoot() {
  store.boot = await api("/api/bootstrap");
  return store.boot;
}

export function typeById(id) {
  return store.boot.record_types.find((t) => t.id === id);
}

export function typeByKey(key) {
  return store.boot.record_types.find((t) => t.key === key);
}

export function activeTypes() {
  return store.boot.record_types.filter((t) => t.active).sort((a, b) => a.sort - b.sort);
}

export function listItems(kind, { includeId } = {}) {
  return store.boot[kind].filter((x) => x.active || x.id === includeId);
}

export function nameOf(kind, id) {
  if (kind === "members") return store.boot.members.find((m) => m.id === id)?.display_name ?? "?";
  return store.boot[kind]?.find((x) => x.id === id)?.name ?? "（已移除）";
}

export function names(kind, ids) {
  return ids.map((id) => nameOf(kind, id)).join("、");
}
