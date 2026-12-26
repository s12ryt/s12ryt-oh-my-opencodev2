// flags.test.ts — 驗證對象：
//   createFlagStore：開關讀取、設定、JSON 持久化、損壞檔回預設        L15-L41
//   formatStatus：狀態文字含每個功能與 on/off                       L42-L54
//   mtime cache（R2）：外部改寫 / 刪檔後仍可見                      L55-L71
//   FEATURES：每個功能的直白名稱與一句說明（側欄與對話框顯示）        L73-L80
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
    expect(text).toContain("inject: off - agent 第一次讀檔時，自動把專案的 README / AGENTS / 規則檔內容一起附上");
  });
});

describe("FEATURES", () => {
  test("每個功能都有直白的名稱與一句說明（側欄與對話框顯示名稱，設定檔與 /tk 沿用 key）", () => {
    expect(FEATURES.inject).toEqual({ key: "inject", label: "讀檔自動附上 README", description: "agent 第一次讀檔時，自動把專案的 README / AGENTS / 規則檔內容一起附上" });
    expect(FEATURES.todoNudge).toEqual({ key: "todoNudge", label: "todo 自動續作", description: "agent 停下來但還有未完成的 todo 時，倒數 2 秒後自動提醒它繼續" });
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
