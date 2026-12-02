// R5 write-guard per-session：已讀記錄依 sessionID 隔離，並提供 clear 供 session.deleted 清理
// L9-L11 fixture：mkdtemp + 已存在檔
// L13-L27 createWriteGuard：跨 session 不共享已讀記錄、同 session 放行、clear 後恢復拒絕
// L29-L48 attachWriteGuard：hook 事件帶 sessionID 時正確分派
import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachWriteGuard, createWriteGuard } from "./write-guard";

const dir = () => {
  const d = mkdtempSync(join(tmpdir(), "omo-wgs-"));
  writeFileSync(join(d, "exists.txt"), "old");
  return d;
};

describe("createWriteGuard per session", () => {
  test("a file read in session A does not unlock writes in session B", () => {
    const p = join(dir(), "exists.txt");
    const g = createWriteGuard();
    g.noteRead(p, "A");
    expect(() => g.checkWrite(p, "B")).toThrow(/read it first/);
    expect(() => g.checkWrite(p, "A")).not.toThrow();
  });

  test("clear(sessionID) drops that session record only", () => {
    const p = join(dir(), "exists.txt");
    const g = createWriteGuard();
    g.noteRead(p, "A");
    g.noteRead(p, "B");
    g.clear("A");
    expect(() => g.checkWrite(p, "A")).toThrow(/read it first/);
    expect(() => g.checkWrite(p, "B")).not.toThrow();
    expect(g.size()).toBe(1);
  });
});

describe("attachWriteGuard with sessionID", () => {
  test("routes read / write records to their own session", async () => {
    const p = join(dir(), "exists.txt");
    const fns: Record<string, (e: any) => void> = {};
    const tool = { hook: async (n: string, f: any) => { fns[n] = f; return { dispose() {} }; } };
    const dispose = await attachWriteGuard(tool as never);
    fns["execute.before"]({ tool: "read", sessionID: "A", input: { filePath: p } });
    expect(() => fns["execute.before"]({ tool: "write", sessionID: "B", input: { filePath: p } })).toThrow(/read it first/);
    fns["execute.after"]({ tool: "write", sessionID: "B", status: "completed", input: { filePath: p } });
    expect(() => fns["execute.before"]({ tool: "write", sessionID: "B", input: { filePath: p } })).not.toThrow();
    expect(typeof dispose).toBe("function");
  });
});
