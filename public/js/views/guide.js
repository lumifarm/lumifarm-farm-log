import { h } from "../lib/dom.js";
import { api } from "../api.js";
import { show } from "../app.js";
import { store } from "../store.js";

const STEPS = [
  ["做完工作再記一筆", "回到首頁，點你做的工作類型：農機使用、種植、除草、土壤改良、農機保養、收穫或檢測。一次工作記一筆。"],
  ["日期、工時、參與成員必填", "工時以 15 分鐘為單位，用 ＋／－ 調整。參與成員點自己和一起做的夥伴。名單外來幫忙的人只填「其他幫忙人數」，不要寫名字。"],
  ["選場域和區塊", "場域目前是樸爪農園，只有一個時會自動帶入。需要區塊的工作請選在哪一塊地做的，之後才能比對同一塊地前後的變化。"],
  ["數字記得單位", "收穫重量、資材用量、土壤數值都要選對單位。收穫和土壤檢測可以按「新增一列」一次記好幾樣。不確定的事寫在備註。"],
  ["照片選填", "拍作物、土壤或機具的狀況就好，盡量不要拍到人臉。"],
  ["記錯了沒關係", "打開那筆紀錄按「編輯」就能修改，系統會保留修改前的版本。不小心刪除也可以請管理者找回來。"],
];

export function renderGuide({ onDone } = {}) {
  const firstTime = !store.boot.me.guide_ack_at;
  const check = h("input", { type: "checkbox" });
  const start = h("button", { class: "btn primary big", type: "button", disabled: true, onclick: async () => {
    start.disabled = true;
    store.boot.me = await api("/api/me/guide", { method: "POST" });
    onDone?.();
  } }, "我看完了，開始使用");
  check.addEventListener("change", () => { start.disabled = !check.checked; });

  show(
    h("h1", {}, firstTime ? `歡迎，${store.boot.me.display_name}` : "填寫說明"),
    firstTime ? h("p", {}, "第一次使用前，請花一分鐘看完怎麼記錄。看完按最下面的按鈕，就可以開始填寫。") : "",
    h("ol", { class: "guide-steps" }, STEPS.map(([title, body]) => h("li", { class: "card" }, h("strong", {}, title), h("p", {}, body)))),
    firstTime
      ? h("div", { class: "card" },
        h("label", { class: "guide-check" }, check, " 我已經看完填寫說明"),
        start)
      : h("a", { class: "btn ghost", href: "#/" }, "回首頁"),
  );
}

export const routes = [[/^#\/guide$/, "settings", () => renderGuide()]];
