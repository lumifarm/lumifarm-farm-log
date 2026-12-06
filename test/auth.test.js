import { env } from "cloudflare:workers";
import { describe, it, expect, beforeEach } from "vitest";
import { handleApi } from "../src/api/router.js";
import { seedMembers, req } from "./helpers.js";

beforeEach(seedMembers);

describe("authentication", () => {
  it("returns 401 without Access header", async () => {
    const res = await handleApi(new Request("https://log.lumifarm.org/api/me"), env);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthenticated");
  });

  it("returns 403 when email not in members", async () => {
    const res = await handleApi(req("/api/me", { jwt: "x" }), env, { verify: async () => ({ email: "z@example.com" }) });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("forbidden");
  });

  it("returns 403 for inactive member", async () => {
    await env.DB.prepare("UPDATE members SET active = 0 WHERE id = 'm_b'").run();
    const res = await handleApi(req("/api/me", { jwt: "x" }), env, { verify: async () => ({ email: "b@example.com" }) });
    expect(res.status).toBe(403);
  });

  it("returns 401 when verify throws", async () => {
    const res = await handleApi(req("/api/me", { jwt: "bad" }), env, { verify: async () => { throw new Error("bad sig"); } });
    expect(res.status).toBe(401);
  });

  it("returns member for valid token (case-insensitive email)", async () => {
    const res = await handleApi(req("/api/me", { jwt: "x" }), env, { verify: async () => ({ email: "A@example.com" }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "m_a", email: "a@example.com", display_name: "測試甲", guide_ack_at: "2026-01-01T00:00:00.000Z" });
  });

  it("uses DEV_AUTH_EMAIL on localhost", async () => {
    const res = await handleApi(new Request("http://localhost:8788/api/me"), { ...env, DEV_AUTH_EMAIL: "a@example.com" });
    expect(res.status).toBe(200);
  });

  it("ignores DEV_AUTH_EMAIL on non-local host", async () => {
    const res = await handleApi(new Request("https://lumifarm-farm-log.pages.dev/api/me"), { ...env, DEV_AUTH_EMAIL: "a@example.com" });
    expect(res.status).toBe(401);
  });

  it("returns 404 for unknown route", async () => {
    const res = await handleApi(req("/api/nope", { jwt: "x" }), env, { verify: async () => ({ email: "a@example.com" }) });
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe("not_found");
  });

  it("verifyAccessJwt rejects when Access is not configured", async () => {
    const { verifyAccessJwt } = await import("../src/lib/auth.js");
    await expect(verifyAccessJwt("x", { ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "" })).rejects.toThrow();
  });
});
