// src/toast-queue.test.ts — toast 佇列檔測試（server 寫入 → TUI 輪詢讀取）
// 索引：L9-L10 tempFile / L14-L17 toast / L20-L29 readToasts / L31-L39 queueToasts / L41-L47 cancelToasts / L49-L57 countdownToasts
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cancelToasts, countdownToasts, queueToasts, readToasts, type QueuedToast } from "./toast-queue";

const tempFile = () => {
  const dir = mkdtempSync(join(tmpdir(), "omo-toast-"));
  mkdirSync(join(dir, ".omo-v2"), { recursive: true });
  return join(dir, ".omo-v2", "toasts.json");
};
const toast = (over: Partial<QueuedToast> = {}): QueuedToast => ({
  id: "t1", sessionID: "s1", at: 1000, ttlMs: 2500, title: "Todo Continuation",
  message: "Resuming in 2s... (3 tasks remaining)", variant: "warning", duration: 900, ...over,
});

describe("toast queue", () => {
  test("reads nothing from a missing or corrupt file and drops expired entries", () => {
    const file = tempFile();
    expect(readToasts(file, 1000)).toEqual([]);
    writeFileSync(file, "not json");
    expect(readToasts(file, 1000)).toEqual([]);
    writeFileSync(file, JSON.stringify({ id: "t1" }));
    expect(readToasts(file, 1000)).toEqual([]);
    writeFileSync(file, JSON.stringify([toast({ id: "live" }), toast({ id: "old", at: 0, ttlMs: 500 }), "x"]));
    expect(readToasts(file, 1000).map((t) => t.id)).toEqual(["live"]);
  });

  test("queues atomically on top of the live entries and caps the file", () => {
    const file = tempFile();
    const live = Array.from({ length: 20 }, (_, i) => toast({ id: `t${i}` }));
    writeFileSync(file, JSON.stringify([...live, toast({ id: "old", at: 0, ttlMs: 500 })]));
    const next = queueToasts(file, [toast({ id: "new" })], 1000);
    expect(next.map((t) => t.id)).toEqual([...live.slice(1).map((t) => t.id), "new"]);
    expect(readToasts(file, 1000)).toEqual(next);
    expect(readdirSync(join(file, ".."))).toEqual(["toasts.json"]);
  });

  test("cancel removes the session's pending toasts and keeps due ones", () => {
    expect(() => cancelToasts(tempFile(), "s1", 1000)).not.toThrow();
    const file = tempFile();
    queueToasts(file, [toast({ id: "due" }), toast({ id: "pending", at: 2000 }), toast({ id: "other", sessionID: "s2", at: 2000 })], 1000);
    cancelToasts(file, "s1", 1000);
    expect(readToasts(file, 1000).map((t) => t.id)).toEqual(["due", "other"]);
  });

  test("queues the original two countdown ticks", () => {
    const ticks = countdownToasts("s1", 5000, 3).map(({ id, ...t }) => t);
    expect(ticks).toEqual([
      { sessionID: "s1", at: 5000, ttlMs: 2500, title: "Todo Continuation", message: "Resuming in 2s... (3 tasks remaining)", variant: "warning", duration: 900 },
      { sessionID: "s1", at: 6000, ttlMs: 2500, title: "Todo Continuation", message: "Resuming in 1s... (3 tasks remaining)", variant: "warning", duration: 900 },
    ]);
    const ids = countdownToasts("s1", 5000, 3).map((t) => t.id);
    expect(new Set(ids).size).toBe(2);
  });
});
