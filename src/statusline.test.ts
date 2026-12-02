// 功能索引
// L8-L12  fixture：建立暫存 flags.json
// L14-L18  readFlags：讀取 JSON、缺檔 / 損壞回 undefined
// L20-L26  statusLine：組成一行狀態列文字

import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFlags, statusLine } from "./statusline";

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

describe("statusLine", () => {
  it("renders the plugin name followed by each flag", () => {
    expect(statusLine({ inject: true, todoNudge: false })).toBe("omo-v2 | inject:on | todoNudge:off");
  });
  it("renders only the plugin name when flags are unavailable", () => {
    expect(statusLine(undefined)).toBe("omo-v2");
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
