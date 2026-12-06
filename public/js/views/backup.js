import { h, toast } from "../lib/dom.js";
import { api } from "../api.js";
import { todayInTaipei, monthKey } from "../lib/time.js";
import { store } from "../store.js";

const REMIND_KEY = "backupRemindedMonth";

function markReminded() {
  localStorage.setItem(REMIND_KEY, monthKey(todayInTaipei()));
}

async function* backupEntries(dump, onProgress) {
  yield { name: "data.json", input: JSON.stringify(dump, null, 2) };
  for (const t of dump.tables.record_types) {
    const res = await fetch(`/api/export/csv?type=${encodeURIComponent(t.id)}`);
    if (res.ok) yield { name: `csv/${t.key}.csv`, input: await res.arrayBuffer() };
  }
  const photos = dump.tables.photos;
  for (let i = 0; i < photos.length; i += 1) {
    const p = photos[i];
    onProgress(`打包照片 ${i + 1}/${photos.length}…`);
    const res = await fetch(`/api/photos/${p.id}?size=full&include_deleted=1`);
    if (res.ok) yield { name: `photos/${p.record_id}/${p.id}.jpg`, input: await res.arrayBuffer() };
  }
}

export async function downloadFullBackup(onProgress = () => {}) {
  const { downloadZip } = await import("../../vendor/client-zip.js");
  onProgress("讀取資料…");
  const dump = await api("/api/export/full");
  const filename = `lumifarm-farm-log-backup-${todayInTaipei()}.zip`;
  const zip = downloadZip(backupEntries(dump, onProgress));
  if (window.showSaveFilePicker) {
    // Stream straight to disk so many photos never sit in memory at once.
    let handle;
    try {
      handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: "ZIP", accept: { "application/zip": [".zip"] } }] });
    } catch {
      return false; // user cancelled
    }
    await zip.body.pipeTo(await handle.createWritable());
  } else {
    const blob = await zip.blob();
    const a = h("a", { href: URL.createObjectURL(blob), download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }
  markReminded();
  return true;
}

function backupButton(label = "下載完整備份") {
  const status = h("span", { class: "muted" });
  const btn = h("button", { class: "btn primary", onclick: async () => {
    btn.disabled = true;
    try {
      if (await downloadFullBackup((s) => { status.textContent = s; })) toast("備份已下載");
      status.textContent = "";
    } catch (err) {
      status.textContent = `備份失敗：${err.message}`;
    } finally {
      btn.disabled = false;
    }
  } }, label);
  return [btn, status];
}

export function backupSection() {
  return h("section", { class: "card" },
    h("h2", {}, "備份"),
    h("p", {}, "下載一個 zip 檔，裡面有全部資料（data.json）、每個紀錄類型的 CSV 和所有照片。請存到 Google 雲端硬碟，就算 Cloudflare 出問題，資料也不會全部不見。"),
    h("p", { class: "muted" }, `系統也會每天自動備份到 Cloudflare。登入身分：${store.boot.me.display_name}`),
    h("div", { class: "actions" }, backupButton()));
}

export function backupReminder() {
  if (localStorage.getItem(REMIND_KEY) === monthKey(todayInTaipei())) return null;
  const box = h("div", { class: "banner reminder" },
    h("div", {}, "💾 這個月還沒下載完整備份"),
    backupButton("現在下載"),
    h("button", { class: "btn", onclick: () => { markReminded(); box.remove(); } }, "本月不再提醒"));
  return box;
}
