// A7 commentChecker / jsonErrorRecovery / edit 寬鬆復原 測試
// L10-L15 repairJson：有效不動、尾逗號 / 圍欄修復、無法修回 unrepaired
// L16-L24 relaxedEdit：忽略 CRLF 與行尾空白、無匹配 undefined、保留內行縮排
// L25-L30 unbalancedComment：略過字串與行註解後計 /* 與 */
// L31-L52 attachRecovery：write .json 自動修復、write/edit 程式碼未閉合註解警告
import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachRecovery, relaxedEdit, repairJson, unbalancedComment } from "./recovery";

const dir = () => mkdtempSync(join(tmpdir(), "omo-rec-"));

describe("repairJson", () => {
  test("valid JSON untouched", () => {
    expect(repairJson('{"a":1}')).toEqual({ text: '{"a":1}', repaired: false });
  });
  test("trailing comma repaired", () => {
    const r = repairJson('{"a":1,}');
    expect(r.repaired).toBe(true);
    expect(JSON.parse(r.text)).toEqual({ a: 1 });
  });
  test("fenced JSON repaired", () => {
    const r = repairJson('```json\n{"a": 1,}\n```');
    expect(r.repaired).toBe(true);
    expect(JSON.parse(r.text)).toEqual({ a: 1 });
  });
  test("unfixable returns unrepaired", () => {
    expect(repairJson("{a:1}").repaired).toBe(false);
  });
});

describe("relaxedEdit", () => {
  test("matches across CRLF and trailing whitespace", () => {
    const out = relaxedEdit("a = 1;  \r\nb = 2;\r\n", "a = 1;\nb = 2;", "a = 10;\nb = 20;");
    expect(out).toBe("a = 10;\r\nb = 20;\r\n");
  });
  test("returns undefined when no match", () => {
    expect(relaxedEdit("x\n", "y", "z")).toBeUndefined();
  });
  test("keeps indentation of inner lines", () => {
    const out = relaxedEdit("{\n  foo();   \n  bar();\n}", "foo();\nbar();", "foo(1);\nbar(2);");
    expect(out).toBe("{\n  foo(1);\n  bar(2);\n}");
  });
});

describe("unbalancedComment", () => {
  test("balanced", () => expect(unbalancedComment("/* a */ x")).toBe(false));
  test("unbalanced", () => expect(unbalancedComment("/* a\n x")).toBe(true));
  test("ignores markers in strings and line comments", () =>
    expect(unbalancedComment('const s = "/*"; // }\n')).toBe(false));
});

describe("attachRecovery", () => {
  test("repairs JSON written with trailing comma", async () => {
    const d = dir();
    const fns: Record<string, any> = {};
    await attachRecovery({ hook: async (n: string, f: any) => { fns[n] = f; return { dispose() {} }; } });
    const p = join(d, "data.json");
    writeFileSync(p, '{"a":1,}');
    const result = { content: [{ type: "text", text: "wrote data.json" }] };
    await fns["execute.after"]({ tool: "write", status: "completed", input: { filePath: p }, result });
    expect(JSON.parse(readFileSync(p, "utf8"))).toEqual({ a: 1 });
    expect(result.content).toEqual([{ type: "text", text: "wrote data.json\n[repaired invalid JSON: removed trailing commas / code fence]" }]);
  });
  test("warns on unbalanced comment in code", async () => {
    const d = dir();
    const fns: Record<string, any> = {};
    await attachRecovery({ hook: async (n: string, f: any) => { fns[n] = f; return { dispose() {} }; } });
    const p = join(d, "a.ts");
    writeFileSync(p, "/* open\nx\n");
    const result = { content: "ok" };
    await fns["execute.after"]({ tool: "edit", status: "completed", input: { filePath: p }, result });
    expect(result.content).toBe("ok\n[warning: unbalanced block comment in file]");
  });
});
