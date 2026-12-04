// A1 read 行號前綴測試
// L7-L11  numberLines：每行 `N: ` 前綴 / 空字串 / 末尾換行不編號
// L23-L41 makeReadTool：name、讀檔回傳帶行號文字（content，不含 output / title）、檔案不存在拋錯

import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeReadTool, numberLines } from "./read";

describe("numberLines", () => {
  test("prefixes every line with its 1-based number", () => {
    expect(numberLines("a\nb\nc")).toBe("1: a\n2: b\n3: c");
  });
  test("does not number the empty line left by a trailing newline", () => {
    expect(numberLines("a\nb\n")).toBe("1: a\n2: b");
  });
  test("returns empty string for empty input", () => {
    expect(numberLines("")).toBe("");
  });
});

describe("makeReadTool", () => {
  const file = () => {
    const p = join(mkdtempSync(join(tmpdir(), "omo-read-")), "t.txt");
    writeFileSync(p, "hello\nworld\n");
    return p;
  };
  test("is named read", () => {
    expect(makeReadTool().name).toBe("read");
  });
  test("returns file content with line numbers", async () => {
    const r = await makeReadTool().execute({ filePath: file() }, {} as never);
    expect(JSON.stringify(r)).toContain("1: hello\\n2: world");
    expect(r.content).toMatch(/^1: hello/);
    expect("output" in r).toBe(false);
  });
  test("throws for a missing file", async () => {
    await expect(makeReadTool().execute({ filePath: join(tmpdir(), `omo-missing-${Date.now()}`) }, {} as never)).rejects.toThrow();
  });
});
