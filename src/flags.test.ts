// flags.test.ts — 驗證對象：
//   createFlagStore：開關讀取、設定、JSON 持久化、損壞檔回預設        L14-L39
//   formatStatus：狀態文字含每個功能與 on/off                       L41-L52
//   mtime cache（R2）：外部改寫 / 刪檔後仍可見                      L54-L73
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FEATURES, createFlagStore, formatStatus } from "./flags";

const dir = () => mkdtempSync(join(tmpdir(), "omo-flags-"));

describe("createFlagStore", () => {
  test("無檔案時每個功能預設為 on", () => {
    const file = join(dir(), "flags.json");
    const store = createFlagStore(file);
    for (const f of Object.values(FEATURES)) expect(store.get(f.key)).toBe(true);
  });

  test("set 後寫入 JSON，新 store 可讀到", () => {
    const file = join(dir(), "flags.json");
    createFlagStore(file).set("inject", false);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ inject: false, todoNudge: true });
    expect(createFlagStore(file).get("inject")).toBe(false);
    expect(createFlagStore(file).get("todoNudge")).toBe(true);
  });

  test("檔案內容損壞時回預設且不丟錯", () => {
    const file = join(dir(), "flags.json");
    writeFileSync(file, "{not json");
    expect(createFlagStore(file).get("inject")).toBe(true);
  });

  test("set 未知功能丟出錯誤", () => {
    const store = createFlagStore(join(dir(), "flags.json"));
    expect(() => store.set("nope" as never, true)).toThrow();
  });
});

describe("formatStatus", () => {
  test("列出每個功能與其 on/off 狀態", () => {
    const store = createFlagStore(join(dir(), "flags.json"));
    store.set("inject", false);
    const text = formatStatus(store);
    expect(text).toContain("inject");
    expect(text).toContain("off");
    expect(text).toContain("todoNudge");
    expect(text).toContain("on");
  });
});

// R2：stat 快取不得遮蔽外部寫入（size / mtime 變更後必頲重讀）
describe("createFlagStore mtime cache", () => {
  test("外部改寫檔案後 get 反映新值", () => {
    const file = join(dir(), "flags.json");
    const store = createFlagStore(file);
    store.set("inject", false);
    expect(store.get("inject")).toBe(false);
    writeFileSync(file, JSON.stringify({ inject: true, todoNudge: false }));
    expect(store.get("inject")).toBe(true);
    expect(store.get("todoNudge")).toBe(false);
  });

  test("檔案被刪除後回預設", () => {
    const file = join(dir(), "flags.json");
    const store = createFlagStore(file);
    store.set("inject", false);
    expect(store.get("inject")).toBe(false);
    rmSync(file);
    expect(store.get("inject")).toBe(true);
  });
});
