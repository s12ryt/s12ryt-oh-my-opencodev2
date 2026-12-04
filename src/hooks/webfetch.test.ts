// A5 webfetchRedirectGuard 測試
// L10-L16 兩個本機 Bun.serve：A（/same → 302 /final、/cross → 302 到 B）、B（回 leaked）
// L20-L24 isCrossOriginRedirect：同源 false、跨源 / 跨協定 true
// L25-L36 makeWebfetchTool：同源跟隨、跨源拒絕、工具名稱與 schema
import { afterAll, describe, expect, test } from "bun:test";
import { isCrossOriginRedirect, makeWebfetchTool } from "./webfetch";

const b = Bun.serve({ port: 0, fetch: () => new Response("leaked") });
const a = Bun.serve({
  port: 0,
  fetch(req) {
    const { pathname } = new URL(req.url);
    if (pathname === "/same") return new Response(null, { status: 302, headers: { location: "/final" } });
    if (pathname === "/final") return new Response("final");
    if (pathname === "/cross") return new Response(null, { status: 302, headers: { location: `${b.url}/x` } });
    return new Response("not found", { status: 404 });
  },
});
afterAll(() => {
  a.stop(true);
  b.stop(true);
});

describe("isCrossOriginRedirect", () => {
  test("same origin false, cross origin / protocol true", () => {
    expect(isCrossOriginRedirect("https://a.com/x", "https://a.com/y")).toBe(false);
    expect(isCrossOriginRedirect("https://a.com/x", "https://b.com/y")).toBe(true);
    expect(isCrossOriginRedirect("http://a.com", "https://a.com")).toBe(true);
  });
});

describe("makeWebfetchTool", () => {
  test("follows same-origin redirects", async () => {
    const r = await makeWebfetchTool().execute({ url: `${a.url}/same` });
    expect(r.content).toBe("final");
    expect("output" in r).toBe(false);
  });
  test("blocks cross-origin redirects", () => {
    expect(makeWebfetchTool().execute({ url: `${a.url}/cross` })).rejects.toThrow(/cross-origin redirect/);
  });
  test("tool shape", () => {
    const t = makeWebfetchTool();
    expect(t.name).toBe("webfetch");
    expect((t.input as { required: string[] }).required).toEqual(["url"]);
  });
});
