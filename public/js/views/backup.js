import { h, toast } from "../lib/dom.js";
import { api } from "../api.js";
import { todayInTaipei, monthKey } from "../lib/time.js";
import { store } from "../store.js";

const REMIND_KEY = "backupRemindedMonth";

function markReminded() {
  localStorage.setItem(REMIND_KEY, monthKey(todayInTaipei()));
}

// Files that can't be fetched are listed in `failed` so the caller can warn instead of
// presenting an incomplete zip as a full backup.
export async function* backupEntries(dump, onProgress, failed, fetchFn = (u) => fetch(u)) {
  const grab = async (url, name) => {
    try {
      const res = await fetchFn(url);
      if (res.ok) return { name, input: await res.arrayBuffer() };
    } catch {
      // network error: fall through
    }
    failed.push(name);
    return null;
  };
  yield { name: "data.json", input: JSON.stringify(dump, null, 2) };
  for (const t of dump.tables.record_types) {
    const entry = await grab(`/api/export/csv?type=${encodeURIComponent(t.id)}`, `csv/${t.key}.csv`);
    if (entry) yield entry;
  }
  const photos = dump.tables.photos;
  for (let i = 0; i < photos.length; i += 1) {
    const p = photos[i];
    onProgress(`打包照片 ${i + 1}/${photos.length}…`);
    const entry = await grab(`/api/photos/${p.id}?size=full&include_deleted=1`, `photos/${p.record_id}/${p.id}.jpg`);
    if (entry) yield entry;
  }
}

export async function downloadFullBackup(onProgress = () => {}) {
  const { downloadZip } = await import("../../vendor/client-zip.js");
  onProgress("讀取資料…");
  const dump = await api("/api/export/full");
  const filename = `lumifarm-farm-log-backup-${todayInTaipei()}.zip`;
  const failed = [];
  const zip = downloadZip(backupEntries(dump, onProgress, failed));
  if (window.showSaveFilePicker) {
    // Stream straight to disk so many photos never sit in memory at once.
    let handle;
    try {
      handle = await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: "ZIP", accept: { "application/zip": [".zip"] } }] });
    } catch {
      return null; // user cancelled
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
  // Only a complete backup counts for this month's reminder.
  if (!failed.length) markReminded();
  return { failed };
}

function backupButton(label = "下載完整備份") {
  const status = h("span", { class: "muted" });
  const btn = h("button", { class: "btn primary", onclick: async () => {
    btn.disabled = true;
    try {
      const result = await downloadFullBackup((s) => { status.textContent = s; });
      status.textContent = "";
      if (result?.failed.length) {
        status.textContent = `備份不完整：有 ${result.failed.length} 個檔案沒有備份到（${result.failed.slice(0, 3).join("、")}${result.failed.length > 3 ? "…" : ""}），請稍後再下載一次。`;
      } else if (result) {
        toast("備份已下載");
      }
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
