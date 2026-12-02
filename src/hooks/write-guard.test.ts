// A6 writeExistingFileGuard 測試
// L8-L16  createWriteGuard：已存在且未讀 → 拒絕；已讀 / 不存在 → 放行
// L17-L29 attachWriteGuard：read 記錄、write 前檢查、write 成功後記錄
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachWriteGuard, createWriteGuard } from "./write-guard";

const dir = () => {
  const d = mkdtempSync(join(tmpdir(), "omo-wg-"));
  writeFileSync(join(d, "exists.txt"), "old");
  return d;
};

describe("createWriteGuard", () => {
  test("refuses existing file that was not read", () => {
    const d = dir();
    const g = createWriteGuard();
    expect(() => g.checkWrite(join(d, "exists.txt"))).toThrow(/read it first/);
  });
  test("allows read or non-existing files", () => {
    const d = dir();
    const g = createWriteGuard();
    g.noteRead(join(d, "exists.txt"));
    expect(() => g.checkWrite(join(d, "exists.txt"))).not.toThrow();
    expect(() => g.checkWrite(join(d, "new.txt"))).not.toThrow();
  });
});

describe("attachWriteGuard", () => {
  test("tracks read and write through tool hooks", async () => {
    const d = dir();
    const fns: Record<string, any> = {};
    await attachWriteGuard({ hook: async (n: string, f: any) => { fns[n] = f; return { dispose() {} }; } });
    const target = join(d, "exists.txt");
    expect(() => fns["execute.before"]({ tool: "write", input: { filePath: target } })).toThrow(/read it first/);
    await fns["execute.before"]({ tool: "read", input: { filePath: target } });
    expect(() => fns["execute.before"]({ tool: "write", input: { filePath: target } })).not.toThrow();
    const created = join(d, "created.txt");
    await fns["execute.after"]({ tool: "write", status: "completed", input: { filePath: created } });
    expect(() => fns["execute.before"]({ tool: "write", input: { filePath: created } })).not.toThrow();
  });
});
