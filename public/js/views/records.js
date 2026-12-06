import { h, toast, fmtHours } from "../lib/dom.js";
import { api } from "../api.js";
import { show } from "../app.js";
import { store, typeById, names, nameOf } from "../store.js";
import { recordSummary } from "./home.js";

const filters = { from: "", to: "", type: "", site: "", plot: "", member: "" };

function select(label, value, options, onChange) {
  return h("label", { class: "field" }, h("span", { class: "label" }, label),
    h("select", { onchange: (e) => onChange(e.target.value) },
      h("option", { value: "" }, "全部"),
      options.map(([v, l]) => h("option", { value: v, selected: v === value }, l))));
}

async function renderList() {
  const list = h("div", { class: "rec-list" });
  const more = h("button", { class: "btn ghost", hidden: true }, "載入更多");
  let next = null;

  async function load(reset) {
    const q = new URLSearchParams({ limit: "30" });
    for (const [k, v] of Object.entries(filters)) if (v) q.set(k, v);
    if (!reset && next) q.set("before", next);
    const res = await api(`/api/records?${q}`);
    if (reset) list.replaceChildren();
    list.append(...res.records.map(recordSummary));
    if (reset && !res.records.length) list.append(h("p", { class: "muted", style: "padding:1rem" }, "沒有符合條件的紀錄。"));
    next = res.next;
    more.hidden = !next;
  }
  more.addEventListener("click", () => load(false));
  const set = (k) => (v) => { filters[k] = v; load(true); };

  show(
    h("h1", {}, "紀錄"),
    h("div", { class: "filters" },
      h("label", { class: "field" }, h("span", { class: "label" }, "從"), h("input", { type: "date", value: filters.from, onchange: (e) => set("from")(e.target.value) })),
      h("label", { class: "field" }, h("span", { class: "label" }, "到"), h("input", { type: "date", value: filters.to, onchange: (e) => set("to")(e.target.value) })),
      select("類型", filters.type, store.boot.record_types.map((t) => [t.id, `${t.icon} ${t.name}`]), set("type")),
      select("場域", filters.site, store.boot.sites.map((s) => [s.id, s.name]), set("site")),
      select("區塊", filters.plot, store.boot.plots.map((p) => [p.id, p.name]), set("plot")),
      select("成員", filters.member, store.boot.members.map((m) => [m.id, m.display_name]), set("member")),
    ),
    list, more,
  );
  await load(true);
}

export function formatValue(def, v) {
  if (v === undefined || v === null) return "";
  switch (def.type) {
    case "number": return `${v.value} ${v.unit}`;
    case "multiselect": return v.join("、");
    case "boolean": return v ? "是" : "否";
    case "ref": return nameOf(def.ref, v);
    default: return String(v);
  }
}

export function recordDetails(record, type) {
  const rows = [
    ["日期", `${record.date}${record.start_time ? ` ${record.start_time}` : ""}`],
    ["場域", record.site_id ? nameOf("sites", record.site_id) : "不指定"],
    ["工時", fmtHours(record.duration_min)],
    ["參與成員", names("members", record.member_ids)],
    ["其他幫忙人數", `${record.helper_count} 人`],
  ];
  if (type.plot_mode !== "none") rows.push(["區塊", names("plots", record.plot_ids)]);
  const out = [h("dl", { class: "kv" }, rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))];
  const flat = h("dl", { class: "kv" });
  for (const def of type.fields) {
    const v = record.data[def.id];
    if (v === undefined) continue;
    const label = def.hidden ? `${def.label}（已隱藏）` : def.label;
    if (def.type === "group") {
      out.push(h("h3", {}, label), ...v.map((row, i) => h("dl", { class: "kv card" },
        h("dt", {}, `第 ${i + 1} 列`), h("dd", {}, ""),
        def.fields.filter((f) => row[f.id] !== undefined).flatMap((f) => [h("dt", {}, f.hidden ? `${f.label}（已隱藏）` : f.label), h("dd", {}, formatValue(f, row[f.id]))]))));
    } else {
      flat.append(h("dt", {}, label), h("dd", {}, formatValue(def, v)));
    }
  }
  out.splice(1, 0, flat);
  if (record.notes) out.push(h("p", {}, h("strong", {}, "備註："), record.notes));
  return out;
}

function lightbox(photoId) {
  const box = h("div", { class: "lightbox", onclick: () => box.remove() }, h("img", { src: `/api/photos/${photoId}?size=full`, alt: "照片" }));
  document.body.append(box);
}

const fmtTime = (iso) => new Date(iso).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false });

async function renderDetail(id) {
  const record = await api(`/api/records/${id}`);
  const type = typeById(record.type_id);
  const revBox = h("div");
  const showRevisions = async () => {
    const revs = await api(`/api/records/${id}/revisions`);
    const items = revs.length
      ? revs.map((r) => h("details", { class: "revision" },
        h("summary", {}, `${fmtTime(r.changed_at)} · ${nameOf("members", r.changed_by)} 修改前的版本`),
        recordDetails(r.snapshot, type)))
      : [h("p", { class: "muted" }, "這筆紀錄沒有被修改過。")];
    revBox.replaceChildren(h("h2", {}, "修改歷史"), ...items);
  };
  show(
    h("h1", {}, `${type.icon} ${type.name}`),
    h("div", { class: "card" }, recordDetails(record, type),
      h("p", { class: "muted" }, `建立：${fmtTime(record.created_at)}（${nameOf("members", record.created_by)}）`,
        record.updated_at !== record.created_at ? `，最後修改：${fmtTime(record.updated_at)}（${nameOf("members", record.updated_by)}）` : "")),
    record.photos.length ? h("div", { class: "thumbs" }, record.photos.map((p) =>
      h("div", { class: "thumb" }, h("img", { src: `/api/photos/${p.id}`, alt: "照片", loading: "lazy", onclick: () => lightbox(p.id) })))) : "",
    h("div", { class: "actions" },
      h("a", { class: "btn primary", href: `#/records/${id}/edit` }, "編輯"),
      h("button", { class: "btn", onclick: showRevisions }, "修改歷史"),
      h("button", { class: "btn danger", onclick: async () => {
        if (!confirm("確定要刪除這筆紀錄？刪除後列表看不到，但修改歷史會保留。")) return;
        await api(`/api/records/${id}`, { method: "DELETE" });
        toast("已刪除");
        location.hash = "#/records";
      } }, "刪除")),
    revBox,
  );
}

export const routes = [
  [/^#\/records$/, "records", () => renderList()],
  [/^#\/records\/([A-Za-z0-9_]+)$/, "records", (m) => renderDetail(m[1])],
];
