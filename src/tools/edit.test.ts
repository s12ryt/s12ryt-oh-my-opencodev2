// A1 hashline edit 測試
// L7-L10  applyEdit：單一替換 / 不存在 / 多匹配 / replaceAll
// L13-L18 applyEdit：hashline 前綴比對 / 空字串刪除
// L21-L30 makeEditTool：name、寫入檔案、錯誤拋出

import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyEdit, makeEditTool } from "./edit";

const content = "alpha\nbeta\ngamma\n";

describe("applyEdit", () => {
  test("replaces a single occurrence", () => {
    expect(applyEdit(content, "beta", "BETA", false)).toEqual({ content: "alpha\nBETA\ngamma\n" });
  });
  test("reports oldString not found", () => {
    const r = applyEdit(content, "delta", "x", false);
    expect(r.error).toContain("oldString not found");
  });
  test("reports multiple matches without replaceAll", () => {
    const r = applyEdit("x\nx\n", "x", "y", false);
    expect(r.error).toContain("multiple matches");
  });
  test("replaces every occurrence with replaceAll", () => {
    expect(applyEdit("x\nx\n", "x", "y", true)).toEqual({ content: "y\ny\n" });
  });
  test("matches oldString that carries `N: ` line prefixes", () => {
    const r = applyEdit(content, "1: alpha\n2: beta", "A\nB", false);
    expect(r.content).toBe("A\nB\ngamma\n");
  });
  test("deletes when newString is empty", () => {
    expect(applyEdit("a\nb\n", "b\n", "", false)).toEqual({ content: "a\n" });
  });
});

describe("makeEditTool", () => {
  const file = () => join(mkdtempSync(join(tmpdir(), "omo-edit-")), "t.txt");
  test("is named edit", () => {
    expect(makeEditTool().name).toBe("edit");
  });
  test("applies the edit to the file and reports it", async () => {
    const p = file();
    writeFileSync(p, content);
    const tool = makeEditTool();
    const r = await tool.execute({ filePath: p, oldString: "gamma", newString: "GAMMA", replaceAll: false }, {} as never);
    expect(readFileSync(p, "utf8")).toBe("alpha\nbeta\nGAMMA\n");
    expect(JSON.stringify(r)).toContain("GAMMA");
    expect(r.content).toContain("Edited");
    expect("output" in r).toBe(false);
  });
  test("throws oldString not found and leaves the file untouched", async () => {
    const p = file();
    writeFileSync(p, content);
    const tool = makeEditTool();
    await expect(tool.execute({ filePath: p, oldString: "nope", newString: "x", replaceAll: false }, {} as never)).rejects.toThrow(
      "oldString not found",
    );
    expect(readFileSync(p, "utf8")).toBe(content);
  });
});
