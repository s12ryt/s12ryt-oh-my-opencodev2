// A2 toolOutputTruncator 測試
// L7-L10  truncateOutput：短輸出不動、剛好等於上限不截斷
// L13-L51 truncateOutput：行數超限截斷並存檔、bytes 超限截斷、無 saveDir 只附標記 / L53-L68 attachTruncator：字串 / text part 陣列 content 皆截斷；error 不動
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachTruncator, truncateOutput } from "./truncate";
import { resultText } from "./result-text";

const dir = () => mkdtempSync(join(tmpdir(), "omo-trunc-"));

describe("truncateOutput", () => {
  test("keeps short output untouched", () => {
    const r = truncateOutput("a\nb", { maxLines: 10, maxBytes: 100 }, dir());
    expect(r.output).toBe("a\nb");
    expect(r.truncated).toBe(false);
    expect(r.savedTo).toBeUndefined();
  });

  test("does not truncate at exact limit", () => {
    const text = Array.from({ length: 3 }, (_, i) => `l${i + 1}`).join("\n");
    const r = truncateOutput(text, { maxLines: 3, maxBytes: 1000 }, dir());
    expect(r.truncated).toBe(false);
  });

  test("truncates by line count and saves full output", () => {
    const d = dir();
    const text = Array.from({ length: 3000 }, (_, i) => `l${i + 1}`).join("\n");
    const r = truncateOutput(text, { maxLines: 2000, maxBytes: 1_000_000 }, d);
    expect(r.truncated).toBe(true);
    expect(r.output.startsWith("l1\nl2\n")).toBe(true);
    expect(r.output).toContain("3000 lines");
    expect(r.output).toContain("truncated");
    expect(readFileSync(r.savedTo!, "utf8")).toBe(text);
  });

  test("truncates by byte count", () => {
    const r = truncateOutput("x".repeat(100_000), { maxLines: 10, maxBytes: 50_000 }, dir());
    expect(r.truncated).toBe(true);
    expect(r.output.length).toBeLessThan(51_000);
    expect(r.output).toContain("truncated");
  });

  test("omits saved path when no saveDir", () => {
    const r = truncateOutput("y\n".repeat(50), { maxLines: 10, maxBytes: 1_000_000 });
    expect(r.truncated).toBe(true);
    expect(r.output).not.toContain("saved to");
    expect(r.savedTo).toBeUndefined();
  });
});

describe("attachTruncator", () => {
  test("rewrites completed text content (string or text parts) and skips errors", async () => {
    let fn: any;
    await attachTruncator({ hook: async (_n: string, f: any) => { fn = f; return { dispose() {} }; } }, { maxLines: 2, maxBytes: 1000 }, dir());
    const ok: any = { status: "completed", result: { content: [{ type: "text", text: "1\n2\n3\n4" }] } };
    await fn(ok);
    expect(resultText(ok.result)).toContain("truncated");
    const str: any = { status: "completed", result: { content: "1\n2\n3\n4" } };
    await fn(str);
    expect(typeof str.result.content).toBe("string");
    expect(str.result.content).toContain("truncated");
    const err: any = { status: "error", error: new Error("x") };
    await fn(err);
    expect(err.error.message).toBe("x");
  });
});
