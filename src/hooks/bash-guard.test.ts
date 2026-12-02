// A3 bashFileReadGuard 測試
// L8-L10  catTargets：選項略過、管道切斷、非 cat 開頭回空
// L11-L25 createBashGuard：大檔拒絕並建議 read、小檔放行、echo cat 不誤判、不存在檔案放行
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachBashGuard, catTargets, createBashGuard } from "./bash-guard";

const dir = () => mkdtempSync(join(tmpdir(), "omo-cat-"));

describe("catTargets", () => {
  test("collects file args and skips options", () => {
    expect(catTargets('cat -n "a b.txt" c.txt')).toEqual(["a b.txt", "c.txt"]);
  });
  test("stops at pipe and ignores non-cat commands", () => {
    expect(catTargets("cat big.txt | head")).toEqual(["big.txt"]);
    expect(catTargets("echo cat big.txt")).toEqual([]);
    expect(catTargets("ls")).toEqual([]);
  });
});

describe("createBashGuard", () => {
  test("refuses to cat a large file and suggests read", () => {
    const d = dir();
    const p = join(d, "big.txt");
    writeFileSync(p, "12345");
    const guard = createBashGuard(4);
    expect(() => guard({ command: `cat ${p}` })).toThrow(/read tool/);
    expect(() => guard({ command: `cat ${p}` })).toThrow(/5 bytes/);
  });
  test("allows small, missing, and non-cat commands", () => {
    const d = dir();
    const small = join(d, "small.txt");
    writeFileSync(small, "1234");
    const guard = createBashGuard(4);
    expect(() => guard({ command: `cat ${small}` })).not.toThrow();
    expect(() => guard({ command: `cat ${join(d, "missing.txt")}` })).not.toThrow();
    expect(() => guard({ command: `echo cat ${join(d, "x.txt")}` })).not.toThrow();
    expect(() => guard({ command: { cmd: "ls" } })).not.toThrow();
  });
});

describe("attachBashGuard", () => {
  test("guards only the bash tool", async () => {
    const d = dir();
    const big = join(d, "big.txt");
    writeFileSync(big, "123456789");
    let fn: any;
    await attachBashGuard({ hook: async (_n: string, f: any) => { fn = f; return { dispose() {} }; } }, 4);
    expect(() => fn({ tool: "read", input: { command: `cat ${big}` } })).not.toThrow();
    expect(() => fn({ tool: "bash", input: { command: `cat ${big}` } })).toThrow(/read tool/);
  });
});