import { h, fmtHours } from "../lib/dom.js";
import { api } from "../api.js";
import { show } from "../app.js";
import { activeTypes, typeById, names, nameOf } from "../store.js";

export function recordSummary(r) {
  const t = typeById(r.type_id);
  const plots = (r.all_plot_ids ?? r.plot_ids).length ? ` · ${names("plots", r.all_plot_ids ?? r.plot_ids)}` : "";
  const helpers = r.helper_count ? ` +${r.helper_count}人` : "";
  return h("a", { class: "rec-row", href: `#/records/${r.id}` },
    h("span", { class: "rec-date" }, r.date.slice(5).replace("-", "/")),
    h("span", { class: "rec-type" }, `${t?.icon ?? ""} ${t?.name ?? "?"}`),
    h("span", { class: "rec-meta" }, `${fmtHours(r.duration_min)} · ${names("members", r.member_ids)}${helpers}${plots}`),
  );
}

export async function renderHome() {
  const [recent, due] = await Promise.all([
    api("/api/records?limit=10"),
    api("/api/stats/maintenance-due").catch(() => []),
  ]);
  const banners = [];
  for (const d of due) {
    banners.push(h("div", { class: `banner ${d.status}` },
      `🔧 ${nameOf("machines", d.machine_id)}：${d.status === "overdue" ? "保養已過期" : "快要保養"}（${d.next_date}）`));
  }
  const reminder = (await import("./backup.js").catch(() => null))?.backupReminder?.();
  show(
    ...banners,
    reminder ?? "",
    h("div", { class: "type-grid" },
      activeTypes().map((t) => h("a", { class: "type-btn", href: `#/new/${t.key}` }, h("span", { class: "icon" }, t.icon), h("span", {}, t.name)))),
    h("h2", {}, "最近紀錄"),
    recent.records.length ? h("div", { class: "rec-list" }, recent.records.map(recordSummary)) : h("p", { class: "muted" }, "還沒有紀錄，點上面的按鈕開始記錄。"),
  );
}
