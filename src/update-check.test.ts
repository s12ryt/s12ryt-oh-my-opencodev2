// 檔頭標註
// L9-L15   parsePackageSpec：拆 npm spec（scoped / 無版本 / 本地路徑回 undefined）
// L17-L26  isNewerVersion：精簡 semver（prerelease 不算更新、範圍版本回 unknown）
// L28-L40  fetchLatestVersion + distTagsUrl：fake fetch 回 dist-tags / 非 ok / throw
// L42-L58  collectPluginPackages + checkUpdates：只看 npm package 來源、只回有新版者
// L60-L64  formatUpdateNotice
// L66-L84  attachUpdateCheck：只對第一個非子 session.created 觸發一次、defer 後 notify；cleanup 後不觸發

import { describe, expect, it } from "bun:test";
import type { FetchLike } from "./update-check";
import { attachUpdateCheck, checkUpdates, collectPluginPackages, distTagsUrl, fetchLatestVersion, formatUpdateNotice, isNewerVersion, parsePackageSpec } from "./update-check";

const json = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

describe("parsePackageSpec", () => {
  it("splits scoped and plain specs, rejects local paths", () => {
    expect(parsePackageSpec("@tarquinen/opencode-dcp@3.2.1")).toEqual({ name: "@tarquinen/opencode-dcp", version: "3.2.1" });
    expect(parsePackageSpec("@tarquinen/opencode-dcp")).toEqual({ name: "@tarquinen/opencode-dcp" });
    expect(parsePackageSpec("micode")).toEqual({ name: "micode" });
    expect(parsePackageSpec("./plugin/x")).toBeUndefined();
  });
});

describe("isNewerVersion", () => {
  it("compares exact versions numerically", () => {
    expect(isNewerVersion("3.1.7", "3.2.1")).toBe(true);
    expect(isNewerVersion("1.0.9", "1.0.10")).toBe(true);
    expect(isNewerVersion("3.2.1", "3.2.1")).toBe(false);
    expect(isNewerVersion("3.2.1", "3.1.7")).toBe(false);
  });
  it("ignores prereleases and treats ranges as unknown", () => {
    expect(isNewerVersion("1.0.0", "1.1.0-beta.1")).toBe(false);
    expect(isNewerVersion("^2.0.4", "2.4.3")).toBe("unknown");
    expect(isNewerVersion(undefined, "2.4.3")).toBe("unknown");
  });
});

describe("fetchLatestVersion", () => {
  it("reads latest from the npm dist-tags endpoint", async () => {
    expect(distTagsUrl("@tarquinen/opencode-dcp")).toBe("https://registry.npmjs.org/-/package/@tarquinen/opencode-dcp/dist-tags");
    expect(await fetchLatestVersion("micode", json({ latest: "0.12.1", next: "0.13.0-rc.1" }) as FetchLike)).toBe("0.12.1");
  });
  it("returns undefined on non-ok or thrown responses", async () => {
    expect(await fetchLatestVersion("micode", json({ error: "not found" }, 404) as FetchLike)).toBeUndefined();
    expect(await fetchLatestVersion("micode", (async () => { throw new Error("offline"); }) as FetchLike)).toBeUndefined();
  });
});

describe("collectPluginPackages", () => {
  it("keeps only npm package sources", () => {
    const infos = [
      { source: { type: "package", target: "@tarquinen/opencode-dcp@3.1.7" } },
      { source: { type: "package", target: "micode", version: "0.10.0" } },
      { source: { type: "local", path: "./plugin/x" } },
      { source: { type: "builtin" } },
      { source: { type: "package", target: "./plugin/y" } },
    ];
    expect(collectPluginPackages(infos as never[])).toEqual([
      { name: "@tarquinen/opencode-dcp", version: "3.1.7" },
      { name: "micode", version: "0.10.0" },
    ]);
  });
});

describe("checkUpdates", () => {
  it("returns only packages with a newer latest", async () => {
    const fetchImpl: FetchLike = async (url) => new Response(JSON.stringify({ latest: url.includes("opencode-dcp") ? "3.2.1" : "0.10.0" }), { status: 200 });
    const r = await checkUpdates({ packages: [{ name: "@tarquinen/opencode-dcp", version: "3.1.7" }, { name: "micode", version: "0.10.0" }], fetchImpl });
    expect(r).toEqual([{ name: "@tarquinen/opencode-dcp", current: "3.1.7", latest: "3.2.1" }]);
  });
});

describe("formatUpdateNotice", () => {
  it("lists name, current and latest", () => {
    const text = formatUpdateNotice([{ name: "micode", current: "0.10.0", latest: "0.12.1" }]);
    expect(text).toContain("update available");
    expect(text).toContain("- micode: 0.10.0 -> 0.12.1");
  });
});

describe("attachUpdateCheck", () => {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const created = (sessionID: string, parentID?: string) => ({ type: "session.created", properties: { info: { id: sessionID, parentID } } });
  const pluginList = async () => [{ source: { type: "package", target: "micode", version: "0.10.0" } }] as never[];
  const fetchImpl: FetchLike = async () => new Response(JSON.stringify({ latest: "0.12.1" }), { status: 200 });

  it("checks once for the first non-child session and notifies it", async () => {
    const notes: Array<[string, string]> = [];
    const event = { subscribe: () => (async function* () { yield created("c1", "p1"); yield created("s1"); yield created("s2"); })() };
    const dispose = attachUpdateCheck({ event, pluginList, notify: async (id, text) => { notes.push([id, text]); }, options: { deferMs: 5, fetchImpl } });
    await sleep(30);
    expect(notes.length).toBe(1);
    expect(notes[0][0]).toBe("s1");
    expect(notes[0][1]).toContain("- micode: 0.10.0 -> 0.12.1");
    dispose();
  });

  it("does nothing when cleaned up before the deferred check fires", async () => {
    const notes: unknown[] = [];
    let release: () => void = () => {};
    const event = { subscribe: () => (async function* () { await new Promise<void>((r) => { release = r; }); yield created("s1"); })() };
    const dispose = attachUpdateCheck({ event, pluginList, notify: async () => { notes.push(1); }, options: { deferMs: 5, fetchImpl } });
    dispose();
    release();
    await sleep(30);
    expect(notes.length).toBe(0);
  });
});
