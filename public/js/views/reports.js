import { h } from "../lib/dom.js";
import { api } from "../api.js";
import { show } from "../app.js";
import { store, typeById, typeByKey, nameOf } from "../store.js";
import { todayInTaipei } from "../lib/time.js";
import { sumByPeriod, listNumericPaths, averageByDate } from "../lib/aggregate.js";

// Validated categorical palette (dataviz reference instance, light surface #ffffff), fixed order.
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const TEXT = "#2f2a24";
const GRID = "#ece6da";

const range = { from: "", to: "", site: "", membersOnly: false };
const charts = [];
let renderToken = 0;
const TOO_MANY = `圖表只畫前 ${SERIES.length} 條，其他的請看下方數據表。`;

function defaultRange() {
  const today = todayInTaipei();
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 11);
  return { from: d.toISOString().slice(0, 10), to: today };
}

function colorFor(keys) {
  // Color follows the entity: a stable index per key from the full, sorted key list.
  const sorted = [...new Set(keys)].sort();
  return (key) => SERIES[sorted.indexOf(key) % SERIES.length];
}

function baseOptions({ stacked = false, yTitle = "" } = {}) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: stacked ? "index" : "nearest", intersect: false },
    plugins: { legend: { position: "bottom", labels: { color: TEXT, usePointStyle: true } }, tooltip: { enabled: true } },
    scales: {
      x: { stacked, grid: { display: false }, ticks: { color: TEXT } },
      y: { stacked, beginAtZero: true, grid: { color: GRID }, ticks: { color: TEXT }, title: { display: Boolean(yTitle), text: yTitle, color: TEXT } },
    },
  };
}

function chartCard(title, config, table, note) {
  const canvas = h("canvas", { role: "img", "aria-label": title });
  const box = h("section", { class: "card" },
    h("h2", {}, title),
    note ? h("p", { class: "muted" }, note) : "",
    h("div", { class: "chart-box" }, canvas),
    h("details", {}, h("summary", {}, "數據表"), table));
  requestAnimationFrame(() => charts.push(new window.Chart(canvas, config)));
  return box;
}

function dataTable(head, rows) {
  return h("table", { class: "data-table" },
    h("thead", {}, h("tr", {}, head.map((c) => h("th", {}, c)))),
    h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c))))));
}

const empty = (title, msg) => h("section", { class: "card" }, h("h2", {}, title), h("p", { class: "muted" }, msg));
const q = (extra = {}) => new URLSearchParams({ from: range.from, to: range.to, ...(range.site ? { site: range.site } : {}), ...extra });

async function personHoursCard() {
  const title = "每月人時";
  const rows = await api(`/api/stats/person-hours?${q(range.membersOnly ? { members_only: "1" } : {})}`);
  if (!rows.length) return empty(title, "這段期間沒有紀錄。");
  const months = [...new Set(rows.map((r) => r.month))].sort();
  const typeIds = [...new Set(rows.map((r) => r.type_id))];
  const color = colorFor(store.boot.record_types.map((t) => t.id));
  const datasets = typeIds.map((id) => ({
    label: typeById(id)?.name ?? id,
    data: months.map((m) => rows.find((r) => r.month === m && r.type_id === id)?.hours ?? 0),
    backgroundColor: color(id), borderColor: "#ffffff", borderWidth: 2, borderRadius: 4, borderSkipped: false,
  }));
  const table = dataTable(["月份", "類型", "人時"], rows.map((r) => [r.month, typeById(r.type_id)?.name ?? r.type_id, r.hours.toFixed(2)]));
  return chartCard(title, { type: "bar", data: { labels: months, datasets }, options: baseOptions({ stacked: true, yTitle: "人時" }) }, table,
    range.membersOnly ? "只算兩位成員（工時 × 參與成員數）" : "全部人時（工時 ×（參與成員數 + 其他幫忙人數））");
}

async function harvestCard(state) {
  const title = "收穫重量";
  const type = typeByKey("harvest");
  if (!type) return empty(title, "找不到收穫類型。");
  const { points } = await api(`/api/stats/series?${q({ type: type.id, path: "f_items.f_weight" })}`);
  if (!points.length) return empty(title, "這段期間沒有收穫紀錄。");
  const keyKind = state.harvestBy === "plot" ? "plots" : "crops";
  const sums = sumByPeriod(points, state.harvestPeriod, (p) => (keyKind === "plots" ? p.plot_id : p.crop_id));
  const periods = [...new Set(sums.map((s) => s.period))].sort();
  const keys = [...new Set(sums.map((s) => `${s.key}|${s.unit}`))];
  const color = colorFor(store.boot[keyKind].map((x) => x.id));
  const datasets = keys.slice(0, SERIES.length).map((k) => {
    const [key, unit] = k.split("|");
    return {
      label: `${nameOf(keyKind, key)}（${unit}）`,
      data: periods.map((p) => sums.find((s) => s.period === p && s.key === key && s.unit === unit)?.sum ?? 0),
      backgroundColor: color(key), borderColor: "#ffffff", borderWidth: 2, borderRadius: 4, borderSkipped: false,
    };
  });
  const table = dataTable(["期間", keyKind === "plots" ? "區塊" : "作物", "重量", "筆數"],
    sums.map((s) => [s.period, nameOf(keyKind, s.key), `${+s.sum.toFixed(2)} ${s.unit}`, s.count]));
  return chartCard(title, { type: "bar", data: { labels: periods, datasets }, options: baseOptions({ stacked: true, yTitle: "公斤" }) }, table,
    keys.length > SERIES.length ? TOO_MANY : "");
}

function lineChartCard(title, points, unitTitle) {
  const color = colorFor(store.boot.plots.map((p) => p.id));
  // Several samples of one plot on the same day are averaged (the table keeps every value).
  const { dates, series } = averageByDate(points, (p) => p.plot_id);
  const datasets = [...series.entries()].slice(0, SERIES.length).map(([plot, values]) => ({
    label: plot ? nameOf("plots", plot) : "未指定區塊",
    data: values,
    borderColor: plot ? color(plot) : "#7b7366", backgroundColor: plot ? color(plot) : "#7b7366",
    borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, pointBorderColor: "#ffffff", pointBorderWidth: 2, spanGaps: true, tension: 0,
  }));
  const options = baseOptions({ yTitle: unitTitle });
  options.scales.y.beginAtZero = false;
  const table = dataTable(["日期", "區塊", "數值"], points.map((p) => [p.date, p.plot_id ? nameOf("plots", p.plot_id) : "—", `${p.value} ${p.unit}`]));
  const notes = [];
  if (points.length > [...series.values()].reduce((n, v) => n + v.filter((x) => x !== null).length, 0)) notes.push("同一天同一區塊有多筆時，圖上畫平均值。");
  if (series.size > SERIES.length) notes.push(TOO_MANY);
  return chartCard(title, { type: "line", data: { labels: dates, datasets }, options }, table, notes.join(""));
}

async function seriesCards(type, paths) {
  const cards = [];
  for (const p of paths) {
    const { points } = await api(`/api/stats/series?${q({ type: type.id, path: p.path })}`);
    if (!points.length) continue;
    // Never mix units on one axis: one chart per unit.
    for (const unit of [...new Set(points.map((x) => x.unit))]) {
      cards.push(lineChartCard(`${p.label}（${unit}）`, points.filter((x) => x.unit === unit), unit));
    }
  }
  return cards;
}

async function soilCards() {
  const type = typeByKey("soil_test");
  if (!type) return [];
  const cards = await seriesCards(type, listNumericPaths(type.fields));
  return cards.length ? cards : [empty("土壤檢測", "這段期間沒有土壤檢測紀錄。")];
}

async function renderReports() {
  const token = ++renderToken;
  while (charts.length) charts.pop().destroy();
  if (!range.from) Object.assign(range, defaultRange());
  if (!window.Chart) throw new Error("圖表元件還沒載入，請重新整理");
  const state = renderReports.state ?? (renderReports.state = { harvestBy: "crop", harvestPeriod: "month", customType: "", customPath: "" });
  const rerender = () => renderReports();

  const customBox = h("div");
  const typeSel = h("select", {}, h("option", { value: "" }, "選擇紀錄類型"),
    store.boot.record_types.filter((t) => listNumericPaths(t.fields).length).map((t) => h("option", { value: t.id, selected: t.id === state.customType }, `${t.icon} ${t.name}`)));
  const pathSel = h("select", {});
  const fillPaths = () => {
    const t = typeById(typeSel.value);
    pathSel.replaceChildren(h("option", { value: "" }, "選擇數值欄位"),
      ...(t ? listNumericPaths(t.fields) : []).map((p) => h("option", { value: p.path, selected: p.path === state.customPath }, p.label)));
  };
  fillPaths();
  typeSel.addEventListener("change", () => { state.customType = typeSel.value; state.customPath = ""; fillPaths(); });
  let customToken = 0;
  pathSel.addEventListener("change", async () => {
    state.customPath = pathSel.value;
    const t = typeById(state.customType);
    const p = t && listNumericPaths(t.fields).find((x) => x.path === state.customPath);
    const mine = ++customToken;
    const cards = p ? await seriesCards(t, [p]) : [];
    if (mine !== customToken) return; // a newer selection is already loading
    customBox.replaceChildren(...cards);
    if (p && !customBox.children.length) customBox.append(h("p", { class: "muted" }, "這段期間沒有資料。"));
  });

  const csvType = h("select", {}, store.boot.record_types.map((t) => h("option", { value: t.id }, `${t.icon} ${t.name}`)));
  const csvLink = h("a", { class: "btn", href: "#", onclick: (e) => {
    e.preventDefault();
    location.href = `/api/export/csv?${q({ type: csvType.value })}`;
  } }, "下載 CSV");

  show(
    h("h1", {}, "報表"),
    h("div", { class: "filters" },
      h("label", { class: "field" }, h("span", { class: "label" }, "從"), h("input", { type: "date", value: range.from, onchange: (e) => { range.from = e.target.value; rerender(); } })),
      h("label", { class: "field" }, h("span", { class: "label" }, "到"), h("input", { type: "date", value: range.to, onchange: (e) => { range.to = e.target.value; rerender(); } })),
      h("label", { class: "field" }, h("span", { class: "label" }, "場域"), h("select", { onchange: (e) => { range.site = e.target.value; rerender(); } },
        h("option", { value: "" }, "全部"),
        store.boot.sites.map((s) => h("option", { value: s.id, selected: s.id === range.site }, s.name))))),
    h("p", {}, h("label", {}, h("input", { type: "checkbox", checked: range.membersOnly, onchange: (e) => { range.membersOnly = e.target.checked; rerender(); } }), " 人時只算兩位成員")),
    h("p", { class: "muted" }, "載入中…"),
  );

  const harvestControls = h("div", { class: "actions" },
    h("select", { onchange: (e) => { state.harvestBy = e.target.value; rerender(); } },
      h("option", { value: "crop", selected: state.harvestBy === "crop" }, "依作物"), h("option", { value: "plot", selected: state.harvestBy === "plot" }, "依區塊")),
    h("select", { onchange: (e) => { state.harvestPeriod = e.target.value; rerender(); } },
      h("option", { value: "month", selected: state.harvestPeriod === "month" }, "每月"), h("option", { value: "quarter", selected: state.harvestPeriod === "quarter" }, "每季")));

  const [ph, hv, soil] = await Promise.all([personHoursCard(), harvestCard(state), soilCards()]);
  // The user changed the range or left the page while loading: a newer render owns the screen.
  if (token !== renderToken || location.hash !== "#/reports") return;
  const main = document.getElementById("main");
  main.lastElementChild.remove();
  main.append(
    ph, harvestControls, hv,
    h("h2", {}, "土壤檢測"), ...soil,
    h("section", { class: "card" }, h("h2", {}, "自訂趨勢"), h("div", { class: "row2" }, typeSel, pathSel), customBox),
    h("section", { class: "card" }, h("h2", {}, "下載 CSV"), h("p", { class: "muted" }, "依上面的期間匯出，可以用 Excel 或 Google 試算表開啟。"), h("div", { class: "num-unit" }, csvType, csvLink)),
  );
  if (state.customPath) pathSel.dispatchEvent(new Event("change"));
}

export const routes = [[/^#\/reports$/, "reports", () => renderReports()]];
