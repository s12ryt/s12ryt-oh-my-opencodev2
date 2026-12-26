// 功能索引
// L9-L13  imports
// L15-L20  fixture：建立暫存 flags.json
// L22-L28  readFlags：讀取 JSON、缺檔 / 損壞回 undefined
// L30-L44  statusLine / statusItems：狀態列文字與功能開關清單（缺檔回退預設全 on）
// L46-L59  toggleFlag：切換單一開關並寫回 flags.json（保留其他鍵）
// L61-L69  readFlags stat cache（R10）

import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFlags, statusItems, statusLine, toggleFlag } from "./statusline";

const dir = () => mkdtempSync(join(tmpdir(), "omo-statusline-"));
const flagsFile = (text: string) => {
  const file = join(dir(), "flags.json");
  if (text) writeFileSync(file, text);
  return file;
};

describe("readFlags", () => {
  it("reads the flags json and falls back to undefined for missing or broken files", () => {
    expect(readFlags(flagsFile(JSON.stringify({ inject: false, todoNudge: true })))).toEqual({ inject: false, todoNudge: true });
    expect(readFlags(flagsFile(""))).toBeUndefined();
    expect(readFlags(flagsFile("{not json"))).toBeUndefined();
  });
});

describe("statusLine / statusItems", () => {
  it("renders the plugin name followed by each flag", () => {
    expect(statusLine({ inject: true, todoNudge: false })).toBe("omo-v2 | inject:on | todoNudge:off");
  });
  it("falls back to the defaults (all on) when flags are unavailable", () => {
    expect(statusLine(undefined)).toBe("omo-v2 | inject:on | todoNudge:on");
  });
  it("lists every feature with its description and state", () => {
    expect(statusItems(undefined)).toEqual([
      { key: "inject", label: "讀檔自動附上 README", description: "agent 第一次讀檔時，自動把專案的 README / AGENTS / 規則檔內容一起附上", on: true },
      { key: "todoNudge", label: "todo 自動續作", description: "agent 停下來但還有未完成的 todo 時，倒數 2 秒後自動提醒它繼續", on: true },
    ]);
    expect(statusItems({ inject: false })[0].on).toBe(false);
  });
});

describe("toggleFlag", () => {
  it("writes the toggled value and keeps the other keys at their defaults", () => {
    const file = join(dir(), "nested", "flags.json");
    toggleFlag(file, "inject");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ inject: false, todoNudge: true });
    toggleFlag(file, "inject");
    expect(readFlags(file)).toEqual({ inject: true, todoNudge: true });
  });
  it("keeps keys that were already changed", () => {
    const file = flagsFile(JSON.stringify({ inject: false, todoNudge: true }));
    toggleFlag(file, "todoNudge");
    expect(readFlags(file)).toEqual({ inject: false, todoNudge: false });
  });
});

describe("readFlags stat cache (R10)", () => {
  it("returns the same object while the file is unchanged and reloads after an external write", () => {
    const file = flagsFile(JSON.stringify({ inject: true }));
    const first = readFlags(file);
    expect(readFlags(file)).toBe(first);
    writeFileSync(file, JSON.stringify({ inject: false, todoNudge: false }));
    expect(readFlags(file)).toEqual({ inject: false, todoNudge: false });
  });
});
