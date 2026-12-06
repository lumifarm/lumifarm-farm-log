import { h, toast } from "./lib/dom.js";
import { loadBoot, store } from "./store.js";
import { renderHome } from "./views/home.js";
import { renderRecordForm } from "./views/record-form.js";
import { renderGuide, routes as guideRoutes } from "./views/guide.js";

const routes = [
  [/^#?\/?$/, "home", () => renderHome()],
  [/^#\/new\/([a-z0-9_]+)$/, "home", (m) => renderRecordForm({ typeKey: m[1] })],
  [/^#\/records\/([A-Za-z0-9_]+)\/edit$/, "records", (m) => renderRecordForm({ recordId: m[1] })],
  ...guideRoutes,
];

export function addRoutes(more) {
  routes.push(...more);
}

const main = () => document.getElementById("main");

export function show(...nodes) {
  main().replaceChildren(...nodes.flat(Infinity).filter((n) => n !== "" && n !== null && n !== undefined));
  window.scrollTo(0, 0);
}

function afterGuide() {
  if (!location.hash || location.hash === "#/") route();
  else location.hash = "#/";
}

async function route() {
  // First login: nothing else is shown until the member has confirmed the guide.
  if (!store.boot.me.guide_ack_at) {
    try {
      renderGuide({ onDone: afterGuide });
    } catch (err) {
      show(h("div", { class: "error" }, err.message || "發生錯誤"));
    }
    return;
  }
  const hash = location.hash || "#/";
  for (const [re, tab, render] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    for (const a of document.querySelectorAll("#tabbar a")) a.classList.toggle("active", a.dataset.tab === tab);
    try {
      await render(m);
    } catch (err) {
      show(h("div", { class: "error" }, err.message || "發生錯誤"), h("button", { class: "btn", onclick: () => route() }, "重試"));
    }
    return;
  }
  show(h("p", {}, "找不到這個頁面。"), h("a", { href: "#/" }, "回首頁"));
}

async function start() {
  try {
    await loadBoot();
  } catch (err) {
    show(h("div", { class: "error" }, err.message || "載入失敗"), h("button", { class: "btn", onclick: () => location.reload() }, "重新整理"));
    return;
  }
  const extra = await Promise.allSettled([
    import("./views/records.js"), import("./views/settings.js"), import("./views/reports.js"),
  ]);
  for (const r of extra) if (r.status === "fulfilled" && r.value.routes) addRoutes(r.value.routes);
  window.addEventListener("hashchange", route);
  route();
}

// Errors from button handlers would otherwise vanish silently.
window.addEventListener("unhandledrejection", (e) => {
  toast(e.reason?.message || "發生錯誤，請再試一次");
});

start();
