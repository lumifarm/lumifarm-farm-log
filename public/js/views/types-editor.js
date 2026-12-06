import { h, toast } from "../lib/dom.js";
import { api } from "../api.js";
import { show } from "../app.js";
import { store, typeById, loadBoot } from "../store.js";
import { nextCustomId } from "../lib/form-model.js";

const TYPE_LABELS = {
  number: "數字", text: "文字", select: "單選", multiselect: "複選", date: "日期", ref: "清單", boolean: "是／否", group: "多列明細",
};
const REF_LABELS = { plots: "區塊", machines: "農機", crops: "作物", materials: "資材" };
const PLOT_MODES = [["none", "不用選區塊"], ["single", "選一個區塊"], ["multi", "可選多個區塊"]];

const splitList = (s) => s.split(/[,，、]/).map((x) => x.trim()).filter(Boolean);

function addFieldForm(type, container, { inGroup, onAdd }) {
  const kinds = Object.keys(TYPE_LABELS).filter((k) => k !== "group" || (!inGroup && !container.some((f) => f.type === "group")));
  const label = h("input", { type: "text", placeholder: "欄位名稱", maxlength: 40 });
  const kind = h("select", {}, kinds.map((k) => h("option", { value: k }, TYPE_LABELS[k])));
  const extra = h("input", { type: "text" });
  const refSel = h("select", {}, Object.entries(REF_LABELS).map(([v, l]) => h("option", { value: v }, l)));
  const extraBox = h("div");
  const drawExtra = () => {
    const k = kind.value;
    if (k === "number") { extra.placeholder = "單位，例如 公斤；有多種單位用頓號分開：株、盤"; extraBox.replaceChildren(extra); }
    else if (k === "select" || k === "multiselect") { extra.placeholder = "選項，用頓號分開：A、B、C"; extraBox.replaceChildren(extra); }
    else if (k === "ref") extraBox.replaceChildren(refSel);
    else extraBox.replaceChildren();
  };
  kind.addEventListener("change", drawExtra);
  drawExtra();
  const err = h("p", { class: "error", hidden: true });
  return h("div", { class: "card" },
    h("strong", {}, inGroup ? "新增明細欄位" : "新增欄位"),
    h("div", { class: "num-unit", style: "margin:.5rem 0" }, label, kind), extraBox, err,
    h("button", { type: "button", class: "btn", style: "margin-top:.5rem", onclick: () => {
      err.hidden = true;
      if (!label.value.trim()) { err.textContent = "請填欄位名稱"; err.hidden = false; return; }
      const def = { id: nextCustomId(type.fields), label: label.value.trim(), type: kind.value };
      if (def.type === "number") {
        const units = splitList(extra.value);
        if (!units.length) { err.textContent = "請填單位"; err.hidden = false; return; }
        if (units.length === 1) def.unit = units[0]; else def.units = units;
      }
      if (def.type === "select" || def.type === "multiselect") {
        def.options = splitList(extra.value);
        if (!def.options.length) { err.textContent = "請填選項"; err.hidden = false; return; }
      }
      if (def.type === "ref") def.ref = refSel.value;
      if (def.type === "group") { def.min_rows = 1; def.fields = []; }
      onAdd(def);
    } }, "加入"));
}

function fieldEditor(type, list, i, prevIds, redraw, inGroup) {
  const f = list[i];
  const isNew = !prevIds.has(f.id);
  const appendInput = h("input", { type: "text", placeholder: f.type === "number" ? "新增單位" : "新增選項" });
  const canAppend = (f.type === "number" && f.units) || f.type === "select" || f.type === "multiselect";
  const move = (d) => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; redraw(); };
  return h("div", { class: "card" },
    h("div", { class: "num-unit" },
      h("input", { type: "text", value: f.label, maxlength: 40, oninput: (e) => { f.label = e.target.value; } }),
      h("span", { class: "unit" }, TYPE_LABELS[f.type])),
    h("p", { class: "muted" },
      f.type === "number" ? `單位：${f.unit ?? f.units.join("、")}` : "",
      f.options ? `選項：${f.options.join("、")}` : "",
      f.ref ? `清單：${REF_LABELS[f.ref]}` : ""),
    canAppend ? h("div", { class: "num-unit" }, appendInput, h("button", { type: "button", class: "btn", onclick: () => {
      const vals = splitList(appendInput.value);
      const target = f.type === "number" ? f.units : f.options;
      for (const v of vals) if (!target.includes(v)) target.push(v);
      redraw();
    } }, "新增")) : "",
    h("div", { class: "actions" },
      h("label", {}, h("input", { type: "checkbox", checked: Boolean(f.required), onchange: (e) => { f.required = e.target.checked || undefined; } }), " 必填"),
      h("label", {}, h("input", { type: "checkbox", checked: Boolean(f.hidden), onchange: (e) => { f.hidden = e.target.checked || undefined; } }), " 隱藏"),
      h("button", { type: "button", class: "link", onclick: () => move(-1) }, "上移"),
      h("button", { type: "button", class: "link", onclick: () => move(1) }, "下移"),
      isNew ? h("button", { type: "button", class: "link danger", onclick: () => { list.splice(i, 1); redraw(); } }, "移除") : ""),
    f.type === "group" && !inGroup ? h("div", { class: "fieldset" },
      h("p", { class: "label" }, "明細欄位"),
      f.fields.map((_, j) => fieldEditor(type, f.fields, j, prevIds, redraw, true)),
      addFieldForm(type, f.fields, { inGroup: true, onAdd: (d) => { f.fields.push(d); redraw(); } })) : "",
  );
}

export async function renderTypeEditor(id) {
  const original = id === "new" ? null : typeById(id);
  if (id !== "new" && !original) throw new Error("找不到這個類型");
  const type = original ? structuredClone(original) : {
    key: `custom_${Date.now().toString(36)}`, name: "", icon: "📝", plot_mode: "multi", sort: 100, active: 1, fields: [],
  };
  const prevIds = new Set();
  for (const f of original?.fields ?? []) { prevIds.add(f.id); for (const s of f.fields ?? []) prevIds.add(s.id); }
  const errorBox = h("div", { class: "error", hidden: true });
  const fieldsBox = h("div");
  const redraw = () => fieldsBox.replaceChildren(
    ...type.fields.map((_, i) => fieldEditor(type, type.fields, i, prevIds, redraw, false)),
    addFieldForm(type, type.fields, { inGroup: false, onAdd: (d) => { type.fields.push(d); redraw(); } }));
  redraw();

  const save = async () => {
    errorBox.hidden = true;
    const body = { key: type.key, name: type.name, icon: type.icon, plot_mode: type.plot_mode, sort: Number(type.sort) || 0, active: type.active, fields: type.fields };
    try {
      await api(original ? `/api/record-types/${original.id}` : "/api/record-types", { method: original ? "PUT" : "POST", body });
      await loadBoot();
      toast("已儲存");
      location.hash = "#/settings";
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
      errorBox.scrollIntoView({ behavior: "smooth" });
    }
  };

  show(
    h("h1", {}, original ? `編輯：${original.name}` : "新增紀錄類型"),
    h("div", { class: "card" },
      h("div", { class: "row2" },
        h("label", { class: "field" }, h("span", { class: "label" }, "名稱"), h("input", { type: "text", value: type.name, maxlength: 20, oninput: (e) => { type.name = e.target.value; } })),
        h("label", { class: "field" }, h("span", { class: "label" }, "圖示"), h("input", { type: "text", value: type.icon, maxlength: 8, oninput: (e) => { type.icon = e.target.value; } }))),
      h("div", { class: "row2" },
        h("label", { class: "field" }, h("span", { class: "label" }, "區塊"), h("select", { onchange: (e) => { type.plot_mode = e.target.value; } },
          PLOT_MODES.map(([v, l]) => h("option", { value: v, selected: v === type.plot_mode }, l)))),
        h("label", { class: "field" }, h("span", { class: "label" }, "排序"), h("input", { type: "number", value: type.sort, oninput: (e) => { type.sort = e.target.value; } }))),
      h("label", {}, h("input", { type: "checkbox", checked: Boolean(type.active), onchange: (e) => { type.active = e.target.checked ? 1 : 0; } }), " 啟用（停用後首頁不顯示，舊紀錄保留）"),
      h("p", { class: "muted" }, "已經存在的欄位不能刪除，只能隱藏；單位和選項只能新增。這樣舊紀錄才不會壞掉。")),
    h("h2", {}, "欄位"),
    fieldsBox, errorBox,
    h("button", { class: "btn primary big", onclick: save }, "儲存"),
    h("a", { class: "btn ghost", href: "#/settings" }, "取消"),
  );
}
