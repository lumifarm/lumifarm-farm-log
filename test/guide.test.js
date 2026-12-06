import { env } from "cloudflare:workers";
import { describe, it, expect, beforeEach } from "vitest";
import { seedMembers, seedLists, call, weeding } from "./helpers.js";

const asNew = { verify: async () => ({ email: "new@example.com" }) };

beforeEach(async () => {
  await seedMembers();
  await seedLists();
  await env.DB.prepare("INSERT OR REPLACE INTO members (id, email, display_name, guide_ack_at) VALUES ('m_new', 'new@example.com', '新志工', NULL)").run();
});

describe("first-login guide", () => {
  it("a new member has not confirmed the guide yet", async () => {
    const me = (await call("/api/bootstrap", {}, asNew)).data.me;
    expect(me.guide_ack_at).toBeNull();
  });

  it("blocks saving anything until the guide is confirmed", async () => {
    const r = await call("/api/records", { method: "POST", body: weeding({ member_ids: ["m_new"] }) }, asNew);
    expect(r.status).toBe(403);
    expect(r.data.error.code).toBe("guide_required");
    const list = await call("/api/lists/crops", { method: "POST", body: { name: "芋頭" } }, asNew);
    expect(list.status).toBe(403);
  });

  it("confirming the guide records the time and unlocks saving", async () => {
    const ack = await call("/api/me/guide", { method: "POST" }, asNew);
    expect(ack.status).toBe(200);
    expect(ack.data.guide_ack_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const again = (await call("/api/me", {}, asNew)).data;
    expect(again.guide_ack_at).toBe(ack.data.guide_ack_at);
    const r = await call("/api/records", { method: "POST", body: weeding({ member_ids: ["m_new"] }) }, asNew);
    expect(r.status).toBe(201);
  });

  it("confirming twice keeps the first time", async () => {
    const first = (await call("/api/me/guide", { method: "POST" }, asNew)).data.guide_ack_at;
    const second = (await call("/api/me/guide", { method: "POST" }, asNew)).data.guide_ack_at;
    expect(second).toBe(first);
  });
});
