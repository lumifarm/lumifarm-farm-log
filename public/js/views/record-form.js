import { h, toast } from "../lib/dom.js";
import { api, ApiError } from "../api.js";
import { show } from "../app.js";
import { store, typeByKey, typeById, listItems } from "../store.js";
import { todayInTaipei } from "../lib/time.js";
import { emptyData, emptyRow, toPayload, fromRecord, defaultSiteId } from "../lib/form-model.js";
import { resizeToJpeg, readTakenAt } from "../lib/image.js";

function chips(options, selected, { multi, onChange }) {
  const wrap = h("div", { class: "chips" });
  const draw = () => {
    wrap.replaceChildren(...options.map(([value, label]) => h("button", {
      type: "button",
      class: `chip${selected.includes(value) ? " on" : ""}`,
      onclick: () => {
        if (multi) selected = selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];
        else selected = selected.includes(value) ? [] : [value];
        onChange(selected);
        draw();
      },
    }, label)));
  };
  draw();
  return wrap;
}

function stepper(value, { step, min, max, format, onChange }) {
  const out = h("output", {}, format(value));
  const set = (v) => {
    value = Math.min(max, Math.max(min, Math.round(v / step) * step));
    out.textContent = format(value);
    onChange(value);
  };
  return h("div", { class: "stepper" },
    h("button", { type: "button", class: "btn round", "aria-label": "減少", onclick: () => set(value - step) }, "−"),
    out,
    h("button", { type: "button", class: "btn round", "aria-label": "增加", onclick: () => set(value + step) }, "＋"));
}

function field(label, control, { required } = {}) {
  // A <div>, not a <label>: clicking a label's text would "click" the first chip/stepper button inside it.
  return h("div", { class: "field" }, h("span", { class: "label" }, label, required ? h("em", {}, " *") : ""), control);
}

function inputFor(def, values) {
  const v = values[def.id];
  const set = (nv) => { values[def.id] = nv; };
  switch (def.type) {
    case "number": {
      const num = h("input", { type: "number", inputmode: "decimal", step: "any", value: v.value, oninput: (e) => { v.value = e.target.value; } });
      if (def.unit !== undefined) return h("div", { class: "num-unit" }, num, h("span", { class: "unit" }, def.unit));
      const units = def.units.includes(v.unit) ? def.units : [...def.units, v.unit];
      const sel = h("select", { onchange: (e) => { v.unit = e.target.value; } }, units.map((u) => h("option", { value: u, selected: u === v.unit }, u)));
      return h("div", { class: "num-unit" }, num, sel);
    }
    case "text":
      return h("textarea", { rows: 2, maxlength: 2000, oninput: (e) => set(e.target.value) }, v);
    case "date":
      return h("input", { type: "date", value: v, onchange: (e) => set(e.target.value) });
    case "boolean":
      return h("input", { type: "checkbox", checked: v, onchange: (e) => set(e.target.checked) });
    case "select": {
      const opts = def.options.includes(v) || !v ? def.options : [...def.options, v];
      return chips(opts.map((o) => [o, o]), v ? [v] : [], { multi: false, onChange: (s) => set(s[0] ?? "") });
    }
    case "multiselect":
      return chips(def.options.map((o) => [o, o]), v, { multi: true, onChange: set });
    case "ref": {
      const items = listItems(def.ref, { includeId: v });
      return h("select", { onchange: (e) => set(e.target.value) },
        h("option", { value: "" }, "請選擇"),
        items.map((it) => h("option", { value: it.id, selected: it.id === v }, it.name)));
    }
    default:
      return h("span", {}, "（不支援的欄位）");
  }
}

function groupEditor(def, values) {
  const wrap = h("div", { class: "group" });
  const draw = () => {
    const rows = values[def.id];
    wrap.replaceChildren(
      ...rows.map((row, i) => h("div", { class: "group-row" },
        h("div", { class: "group-head" }, h("strong", {}, `第 ${i + 1} 列`),
          rows.length > (def.min_rows ?? 0) ? h("button", { type: "button", class: "link danger", onclick: () => { rows.splice(i, 1); draw(); } }, "刪除這列") : ""),
        def.fields.filter((f) => !f.hidden).map((f) => field(f.label, inputFor(f, row), { required: f.required })))),
      h("button", { type: "button", class: "btn ghost", onclick: () => { rows.push(emptyRow(def)); draw(); } }, `＋ 新增一列${def.label}`),
    );
  };
  draw();
  return wrap;
}

async function uploadPhotos(recordId, files, progress) {
  let done = 0;
  const failed = [];
  for (const file of files) {
    progress.textContent = `上傳照片 ${done + 1}/${files.length}…`;
    try {
      const [full, thumb, takenAt] = await Promise.all([resizeToJpeg(file, 1600), resizeToJpeg(file, 400), readTakenAt(file)]);
      const form = new FormData();
      form.append("full", full.blob, "full.jpg");
      form.append("thumb", thumb.blob, "thumb.jpg");
      form.append("width", String(full.width));
      form.append("height", String(full.height));
      if (takenAt) form.append("taken_at", takenAt);
      await api(`/api/records/${recordId}/photos`, { method: "POST", form });
    } catch (err) {
      failed.push(`${file.name}：${err.message}`);
    }
    done += 1;
  }
  return failed;
}

export async function renderRecordForm({ typeKey, recordId }) {
  let record = null;
  let type;
  if (recordId) {
    record = await api(`/api/records/${recordId}`);
    type = typeById(record.type_id);
  } else {
    type = typeByKey(typeKey);
  }
  if (!type) throw new Error("找不到這個紀錄類型");

  const state = record ? fromRecord(record, type) : {
    date: todayInTaipei(), start_time: "", hours: 1, helper_count: 0,
    member_ids: [store.boot.me.id], plot_ids: [], site_id: defaultSiteId(store.boot.sites), notes: "", data: emptyData(type.fields),
  };
  let newFiles = [];
  const errorBox = h("div", { class: "error", hidden: true });
  const progress = h("p", { class: "muted" });
  const preview = h("div", { class: "thumbs" });

  const members = store.boot.members.filter((m) => m.active || state.member_ids.includes(m.id));
  const plotField = type.plot_mode === "none" ? "" : field(type.plot_mode === "single" ? "區塊（選一個）" : "區塊（可複選）",
    chips(listItems("plots", {}).concat(store.boot.plots.filter((p) => !p.active && state.plot_ids.includes(p.id))).map((p) => [p.id, p.name]),
      state.plot_ids, { multi: type.plot_mode === "multi", onChange: (s) => { state.plot_ids = s; } }), { required: true });

  const sites = store.boot.sites.filter((s) => s.active || s.id === state.site_id);
  const siteField = field("場域（選填）", h("select", { onchange: (e) => { state.site_id = e.target.value; } },
    h("option", { value: "" }, "不指定"),
    sites.map((s) => h("option", { value: s.id, selected: s.id === state.site_id }, s.name))));

  const existingPhotos = record ? h("div", { class: "thumbs" }, record.photos.map((p) => {
    const box = h("div", { class: "thumb" },
      h("img", { src: `/api/photos/${p.id}`, alt: "照片", loading: "lazy" }),
      h("button", { type: "button", class: "thumb-del", "aria-label": "刪除照片", onclick: async () => {
        if (!confirm("確定刪除這張照片？")) return;
        await api(`/api/photos/${p.id}`, { method: "DELETE" });
        box.remove();
      } }, "×"));
    return box;
  })) : "";

  const fileInput = h("input", { type: "file", accept: "image/*", multiple: true, onchange: (e) => {
    newFiles = [...newFiles, ...e.target.files];
    e.target.value = "";
    preview.replaceChildren(...newFiles.map((f, i) => h("div", { class: "thumb" },
      h("img", { src: URL.createObjectURL(f), alt: f.name }),
      h("button", { type: "button", class: "thumb-del", onclick: () => { newFiles.splice(i, 1); fileInput.dispatchEvent(new Event("change")); } }, "×"))));
  } });

  const submit = h("button", { type: "submit", class: "btn primary big" }, record ? "儲存修改" : "記錄");

  async function onSubmit(e) {
    e.preventDefault();
    errorBox.hidden = true;
    submit.disabled = true;
    try {
      const payload = toPayload(state, type);
      const saved = record
        ? await api(`/api/records/${record.id}`, { method: "PUT", body: { ...payload, updated_at: record.updated_at } })
        : await api("/api/records", { method: "POST", body: payload });
      record = saved;
      const failed = newFiles.length ? await uploadPhotos(saved.id, newFiles, progress) : [];
      if (failed.length) {
        newFiles = [];
        errorBox.replaceChildren(h("p", {}, "紀錄已儲存，但有照片上傳失敗："), ...failed.map((f) => h("p", {}, f)),
          h("a", { href: `#/records/${saved.id}/edit` }, "回到這筆紀錄重新上傳"));
        errorBox.hidden = false;
        return;
      }
      toast(recordId ? "已儲存" : "已記錄");
      location.hash = "#/";
    } catch (err) {
      errorBox.replaceChildren(h("p", {}, err.message));
      if (err instanceof ApiError && err.code === "conflict") {
        errorBox.append(h("button", { type: "button", class: "btn", onclick: async () => {
          const fresh = await api(`/api/records/${record.id}`);
          record.updated_at = fresh.updated_at;
          errorBox.replaceChildren(h("p", {}, "已取得最新版本的時間戳記。你填的內容還在，確認後再按一次儲存會覆蓋對方的修改；想先看對方改了什麼，請另開分頁查看這筆紀錄。"));
        } }, "重新載入"));
      }
      errorBox.hidden = false;
      errorBox.scrollIntoView({ behavior: "smooth" });
    } finally {
      submit.disabled = false;
      progress.textContent = "";
    }
  }

  show(h("form", { class: "record-form", onsubmit: onSubmit },
    h("h1", {}, `${type.icon} ${type.name}`, record ? "（編輯）" : ""),
    h("div", { class: "row2" },
      field("日期", h("input", { type: "date", required: true, value: state.date, onchange: (e) => { state.date = e.target.value; } }), { required: true }),
      field("開始時間", h("input", { type: "time", value: state.start_time, onchange: (e) => { state.start_time = e.target.value; } }))),
    siteField,
    field("工時", stepper(state.hours, { step: 0.25, min: 0, max: 24, format: (v) => `${v} 小時`, onChange: (v) => { state.hours = v; } }), { required: true }),
    field("參與成員", chips(members.map((m) => [m.id, m.display_name]), state.member_ids, { multi: true, onChange: (s) => { state.member_ids = s; } }), { required: true }),
    field("其他幫忙人數", stepper(state.helper_count, { step: 1, min: 0, max: 500, format: (v) => `${v} 人`, onChange: (v) => { state.helper_count = v; } })),
    plotField,
    type.fields.filter((f) => !f.hidden).map((f) => (f.type === "group"
      ? h("fieldset", { class: "fieldset" }, h("legend", {}, f.label), groupEditor(f, state.data))
      : field(f.label, inputFor(f, state.data), { required: f.required }))),
    field("備註", h("textarea", { rows: 3, maxlength: 5000, oninput: (e) => { state.notes = e.target.value; } }, state.notes)),
    field("照片（選填）", h("div", {}, existingPhotos, preview, fileInput)),
    errorBox, progress, submit,
    record ? h("a", { class: "btn ghost", href: `#/records/${record.id}` }, "取消") : h("a", { class: "btn ghost", href: "#/" }, "取消"),
  ));
}
