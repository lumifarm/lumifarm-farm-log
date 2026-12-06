import { h, toast } from "../lib/dom.js";
import { api } from "../api.js";
import { show } from "../app.js";
import { store, loadBoot } from "../store.js";

const LISTS = [
  ["sites", "場域", "例如：樸爪農園、社區菜園"],
  ["plots", "區塊", "例如：東區、溫室"],
  ["machines", "農機", "例如：割草機、中耕機"],
  ["crops", "作物", "例如：地瓜葉、茄子"],
  ["materials", "資材", "例如：堆肥、粗糠"],
];

async function refresh() {
  await loadBoot();
  await renderSettings();
}

function listSection([kind, title, placeholder]) {
  const input = h("input", { type: "text", placeholder, maxlength: 60 });
  const add = async (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    await api(`/api/lists/${kind}`, { method: "POST", body: { name: input.value.trim() } });
    toast(`已新增${title}`);
    await refresh();
  };
  return h("section", { class: "card" },
    h("h2", {}, title),
    store.boot[kind].length ? store.boot[kind].map((item) => h("div", { class: `list-item${item.active ? "" : " inactive"}` },
      h("span", { class: "name" }, item.name),
      h("button", { class: "link", onclick: async () => {
        const name = prompt(`新的${title}名稱`, item.name);
        if (!name || !name.trim() || name.trim() === item.name) return;
        await api(`/api/lists/${kind}/${item.id}`, { method: "PUT", body: { name: name.trim() } });
        await refresh();
      } }, "改名"),
      h("button", { class: `link${item.active ? " danger" : ""}`, onclick: async () => {
        await api(`/api/lists/${kind}/${item.id}`, { method: "PUT", body: { active: item.active ? 0 : 1 } });
        await refresh();
      } }, item.active ? "停用" : "啟用"))) : h("p", { class: "muted" }, "還沒有項目。"),
    h("form", { class: "num-unit", onsubmit: add, style: "margin-top:.75rem" }, input, h("button", { class: "btn", type: "submit" }, "新增")));
}

async function renderSettings() {
  const backup = await import("./backup.js").catch(() => null);
  show(
    h("h1", {}, "設定"),
    h("section", { class: "card" }, h("h2", {}, "填寫說明"), h("p", { class: "muted" }, "第一次登入時看過的教學，可以隨時再看一次。"), h("a", { class: "btn", href: "#/guide" }, "📖 再看一次填寫說明")),
    h("section", { class: "card" },
      h("h2", {}, "紀錄類型"),
      [...store.boot.record_types].sort((a, b) => a.sort - b.sort).map((t) => h("div", { class: `list-item${t.active ? "" : " inactive"}` },
        h("span", { class: "name" }, `${t.icon} ${t.name}`),
        h("a", { class: "link", href: `#/settings/types/${t.id}` }, "編輯"))),
      h("a", { class: "btn ghost", href: "#/settings/types/new" }, "＋ 新增紀錄類型")),
    LISTS.map(listSection),
    backup?.backupSection ? backup.backupSection() : "",
  );
}

export const routes = [
  [/^#\/settings$/, "settings", () => renderSettings()],
  [/^#\/settings\/types\/(new|[A-Za-z0-9_]+)$/, "settings", async (m) => (await import("./types-editor.js")).renderTypeEditor(m[1])],
];
