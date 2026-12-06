import { env } from "cloudflare:workers";
import { describe, it, expect, beforeEach } from "vitest";
import { seedMembers, seedLists, call, weeding } from "./helpers.js";

const JPEG = (size = 100) => {
  const b = new Uint8Array(size);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return new Blob([b], { type: "image/jpeg" });
};
const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])], { type: "image/png" });

function photoForm({ full = JPEG(2000), thumb = JPEG(200), taken_at = "2026-12-06T01:02:03.000Z" } = {}) {
  const f = new FormData();
  f.append("full", full, "full.jpg");
  f.append("thumb", thumb, "thumb.jpg");
  f.append("width", "1600");
  f.append("height", "1200");
  if (taken_at) f.append("taken_at", taken_at);
  return f;
}

let recordId;
beforeEach(async () => {
  await seedMembers();
  await seedLists();
  recordId = (await call("/api/records", { method: "POST", body: weeding() })).data.id;
});

const upload = (id = recordId, form = photoForm()) => call(`/api/records/${id}/photos`, { method: "POST", form });

describe("photos", () => {
  it("uploads and serves thumb and full", async () => {
    const r = await upload();
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ width: 1600, height: 1200, taken_at: "2026-12-06T01:02:03.000Z" });
    const full = await call(`/api/photos/${r.data.id}?size=full`);
    expect(full.status).toBe(200);
    expect(full.res.headers.get("content-type")).toBe("image/jpeg");
    expect(full.res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    const thumb = await call(`/api/photos/${r.data.id}`);
    expect(thumb.status).toBe(200);
    expect(await env.PHOTOS.head(`photos/${recordId}/${r.data.id}.jpg`)).not.toBeNull();
    expect(await env.PHOTOS.head(`photos/${recordId}/${r.data.id}_thumb.jpg`)).not.toBeNull();
    const rec = await call(`/api/records/${recordId}`);
    expect(rec.data.photos.map((p) => p.id)).toEqual([r.data.id]);
  });

  it("rejects non-jpeg with 400", async () => {
    const r = await upload(recordId, photoForm({ full: PNG }));
    expect(r.status).toBe(400);
    expect(r.data.error.code).toBe("not_jpeg");
  });

  it("rejects missing files and bad dimensions", async () => {
    const f = new FormData();
    f.append("full", JPEG(), "a.jpg");
    expect((await upload(recordId, f)).status).toBe(400);
    const g = photoForm();
    g.set("width", "abc");
    expect((await upload(recordId, g)).status).toBe(400);
  });

  it("rejects 11MB full with 413", async () => {
    const r = await upload(recordId, photoForm({ full: JPEG(11 * 1024 * 1024) }));
    expect(r.status).toBe(413);
    expect(r.data.error.code).toBe("too_large");
  });

  it("rejects 2MB thumb with 413", async () => {
    expect((await upload(recordId, photoForm({ thumb: JPEG(2 * 1024 * 1024) }))).status).toBe(413);
  });

  it("404 when record deleted", async () => {
    await call(`/api/records/${recordId}`, { method: "DELETE" });
    expect((await upload()).status).toBe(404);
  });

  it("404 for unknown photo id", async () => {
    expect((await call("/api/photos/ph_nope")).status).toBe(404);
  });

  it("deleted photo is 404 and not listed in record.photos", async () => {
    const r = await upload();
    expect((await call(`/api/photos/${r.data.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await call(`/api/photos/${r.data.id}`)).status).toBe(404);
    expect((await call(`/api/records/${recordId}`)).data.photos).toEqual([]);
    expect(await env.PHOTOS.head(`photos/${recordId}/${r.data.id}.jpg`)).not.toBeNull();
  });

  it("limits to 20 photos per record", async () => {
    for (let i = 0; i < 20; i++) expect((await upload()).status).toBe(201);
    const r = await upload();
    expect(r.status).toBe(400);
    expect(r.data.error.code).toBe("too_many_photos");
  });

  it("include_deleted serves a soft-deleted photo for backups", async () => {
    const r = await upload();
    await call(`/api/photos/${r.data.id}`, { method: "DELETE" });
    const got = await call(`/api/photos/${r.data.id}?size=full&include_deleted=1`);
    expect(got.status).toBe(200);
    expect(got.res.headers.get("content-type")).toBe("image/jpeg");
  });
});
