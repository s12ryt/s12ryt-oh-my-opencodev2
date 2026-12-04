/*
 * 檔頭標註（E1 注入，omo directoryAgentsInjector / directoryReadmeInjector / rulesInjector 精簡版）
 *  L10-L34  fixture：建立 root / src 目錄、AGENTS.md、README.md、.claude/rules/*.md、.github/instructions
 *  L36-L41  findFilesUp：由根到葉、不含不存在檔
 *  L43-L47  findRuleFiles：依來源優先順序、只收 .md / .mdc
 *  L49-L57  parseRuleFrontmatter：單行、清單、alwaysApply、無 frontmatter
 *  L59-L67  shouldApplyRule：alwaysApply / glob 命中路徑與 basename / ! 排除 / 無 pattern 不套用
 *  L69-L88  injectReadResult：Directory Context + Project README + Rule 區塊格式；第二次不重複；.test.ts 套用 instructions
 *  L125-L148 attachInjectors：read 完成且開關 on → 附加（content 為 text part 陣列或字串）；off / 非 read → 不動
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { attachInjectors, findFilesUp, findRuleFiles, injectReadResult, parseRuleFrontmatter, shouldApplyRule } from "./inject";
import { resultText } from "./hooks/result-text";

const dirs: string[] = [];
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "omo-inject-"));
  dirs.push(root);
  const w = (rel: string, content: string) => {
    const p = join(root, rel);
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, content);
  };
  w("AGENTS.md", "# Root agents");
  w("README.md", "# Root readme");
  w("src/AGENTS.md", "# Src agents");
  w("src/a.ts", "export const a = 1;");
  w("src/skip.ts", "export const s = 1;");
  w("src/a.test.ts", "test();");
  w(".claude/rules/always.md", "---\nalwaysApply: true\n---\nAlways body");
  w(".claude/rules/ts-rule.md", '---\nglobs:\n  - "**/*.ts"\n---\nTS rule body');
  w(".claude/rules/neg.md", '---\nglobs: ["**/*.ts", "!**/skip.ts"]\n---\nNeg body');
  w(".claude/rules/nopattern.md", "---\ndescription: x\n---\nNo pattern body");
  w(".github/instructions/test.instructions.md", '---\napplyTo: "**/*.test.ts"\n---\nTest body');
  return root;
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

describe("findFilesUp", () => {
  test("collects existing files from root to leaf", () => {
    const root = fixture();
    const got = findFilesUp(join(root, "src"), root, "AGENTS.md");
    expect(got).toEqual([join(root, "AGENTS.md"), join(root, "src", "AGENTS.md")]);
  });
});

describe("findRuleFiles", () => {
  test("lists rule files by source priority, .md and .mdc only", () => {
    const root = fixture();
    writeFileSync(join(root, ".claude", "rules", "notes.txt"), "ignored");
    const got = findRuleFiles(root).map((p) => basename(p));
    expect(got).toEqual(["always.md", "neg.md", "nopattern.md", "ts-rule.md", "test.instructions.md"]);
  });
});

describe("parseRuleFrontmatter", () => {
  test("parses single-line glob list, body and alwaysApply", () => {
    expect(parseRuleFrontmatter('---\nglobs: "**/*.ts", "src/*.js"\nalwaysApply: true\n---\nBody line')).toEqual({
      metadata: { globs: ["**/*.ts", "src/*.js"], alwaysApply: "true" },
      body: "Body line",
    });
  });
  test("parses indented list form", () => {
    expect(parseRuleFrontmatter("---\npaths:\n  - a\n  - b\n---\nB").metadata).toEqual({ paths: ["a", "b"] });
  });
  test("no frontmatter → empty metadata and full body", () => {
    expect(parseRuleFrontmatter("plain")).toEqual({ metadata: {}, body: "plain" });
  });
});

describe("shouldApplyRule", () => {
  test("alwaysApply", () => { expect(shouldApplyRule({ alwaysApply: "true" }, "anything")).toBe("alwaysApply"); });
  test("glob matches relative path and basename", () => {
    expect(shouldApplyRule({ globs: ["**/*.ts"] }, "src/a.ts")).toBe("glob: **/*.ts");
    expect(shouldApplyRule({ applyTo: ["*.ts"] }, "src/a.ts")).toBe("glob: *.ts");
  });
  test("negation excludes", () => {
    expect(shouldApplyRule({ globs: ["**/*.ts", "!**/skip.ts"] }, "src/skip.ts")).toBeUndefined();
    expect(shouldApplyRule({ globs: ["**/*.ts", "!**/skip.ts"] }, "src/a.ts")).toBe("glob: **/*.ts");
  });
  test("no patterns → not applied", () => { expect(shouldApplyRule({ description: "x" }, "src/a.ts")).toBeUndefined(); });
});

describe("injectReadResult", () => {
  test("appends directory context, project README and matching rules", () => {
    const root = fixture();
    const r = injectReadResult({ rootDir: root, filePath: join(root, "src", "a.ts"), text: "1: export const a = 1;", injected: new Set() });
    expect(r.text.startsWith("1: export const a = 1;")).toBe(true);
    expect(r.text).toContain(`[Directory Context: ${join(root, "AGENTS.md")}]\n# Root agents`);
    expect(r.text).toContain(`[Directory Context: ${join(root, "src", "AGENTS.md")}]\n# Src agents`);
    expect(r.text).toContain(`[Project README: ${join(root, "README.md")}]\n# Root readme`);
    expect(r.text).toContain("[Rule: .claude/rules/always.md]\n[Match: alwaysApply]\nAlways body");
    expect(r.text).toContain("[Rule: .claude/rules/ts-rule.md]\n[Match: glob: **/*.ts]\nTS rule body");
    expect(r.text).not.toContain("test.instructions.md");
    expect(r.text).not.toContain("nopattern.md");
    expect(r.injected).toHaveLength(6);
  });
  test("second read of the same file adds nothing", () => {
    const root = fixture();
    const injected = new Set<string>();
    const first = injectReadResult({ rootDir: root, filePath: join(root, "src", "a.ts"), text: "x", injected });
    const second = injectReadResult({ rootDir: root, filePath: join(root, "src", "a.ts"), text: "x", injected });
    expect(second.text).toBe("x");
    expect(second.injected).toEqual([]);
    expect(injected.size).toBe(first.injected.length);
  });
  test("github instructions apply to .test.ts", () => {
    const root = fixture();
    const r = injectReadResult({ rootDir: root, filePath: join(root, "src", "a.test.ts"), text: "t", injected: new Set() });
    expect(r.text).toContain("[Rule: .github/instructions/test.instructions.md]\n[Match: glob: **/*.test.ts]\nTest body");
  });
});

describe("attachInjectors", () => {
  function setup(flag: boolean) {
    const root = fixture();
    const fns: Record<string, (e: any) => Promise<void>> = {};
    const tool = { hook: async (name: string, fn: any) => { fns[name] = fn; return { dispose() {} }; } };
    const cleanup = attachInjectors(tool as never, { get: () => flag }, { rootDir: root });
    return { root, fns, cleanup };
  }
  test("read content gets injections when the switch is on", async () => {
    const { root, fns } = setup(true);
    // host 2.4.3 在 execute.after 之前把字串 content 正規化成 text part 陣列
    const e = { tool: "read", status: "completed", sessionID: "s1", input: { filePath: join(root, "src", "a.ts") }, result: { content: [{ type: "text", text: "body" }] } };
    await fns["execute.after"](e);
    expect(resultText(e.result)?.startsWith("body")).toBe(true);
    expect(resultText(e.result)).toContain("[Project README:");
  });
  test("plain string content is supported too", async () => {
    const { root, fns } = setup(true);
    const e = { tool: "read", status: "completed", sessionID: "s1", input: { filePath: join(root, "src", "a.ts") }, result: { content: "body" } };
    await fns["execute.after"](e);
    expect(typeof e.result.content).toBe("string");
    expect(resultText(e.result)?.startsWith("body")).toBe(true);
  });
  test("switch off or non-read tool leaves content untouched", async () => {
    const { root, fns } = setup(false);
    const e = { tool: "read", status: "completed", sessionID: "s1", input: { filePath: join(root, "src", "a.ts") }, result: { content: [{ type: "text", text: "body" }] } };
    await fns["execute.after"](e);
    expect(e.result.content).toEqual([{ type: "text", text: "body" }]);
    const edit = { tool: "edit", status: "completed", sessionID: "s1", input: { filePath: join(root, "src", "a.ts") }, result: { content: "edited" } };
    await fns["execute.after"](edit);
    expect(edit.result.content).toBe("edited");
  });
  test("rule files really exist for the fixture", () => {
    const root = fixture();
    expect(readFileSync(join(root, ".claude", "rules", "always.md"), "utf8")).toContain("Always body");
  });
});
