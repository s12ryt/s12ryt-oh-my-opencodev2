// inject-cache.test.ts — 驗證對象（R3 / R4 快取）：
//   globToRegExp：同 pattern 回同一 RegExp，test 無狀態             L9-L19
//   parseRuleFile：檔案未變回同一物件，改寫後重解析               L21-L32
//   findRuleFiles：來源目錄未變回同一陣列，新增檔案後重掃           L34-L46
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findRuleFiles, globToRegExp, parseRuleFile, shouldApplyRule } from "./inject";

const dir = () => mkdtempSync(join(tmpdir(), "omo-inject-cache-"));

describe("R3 globToRegExp cache", () => {
  test("同 pattern 回同一 RegExp 實例", () => {
    expect(globToRegExp("**/*.ts")).toBe(globToRegExp("**/*.ts"));
    expect(globToRegExp("**/*.ts")).not.toBe(globToRegExp("*.ts"));
  });

  test("共用 RegExp 的 test 無狀態", () => {
    const re = globToRegExp("src/*.ts");
    expect(re.test("src/a.ts")).toBe(true);
    expect(re.test("src/a.ts")).toBe(true);
    expect(re.test("lib/a.ts")).toBe(false);
  });
});

describe("R4 rule file cache", () => {
  test("parseRuleFile 未變更回同一物件，改寫後重解析", () => {
    const p = join(dir(), "rule.md");
    writeFileSync(p, "---\nglobs: **/*.ts\n---\nfirst");
    const a = parseRuleFile(p);
    expect(parseRuleFile(p)).toBe(a);
    writeFileSync(p, "---\nglobs: **/*.js\n---\nsecond version");
    const b = parseRuleFile(p);
    expect(b).not.toBe(a);
    expect(shouldApplyRule(b.metadata, "x.js")).toBe("glob: **/*.js");
  });

  test("findRuleFiles 目錄未變回同一陣列，新增檔案後重掃", () => {
    const d = dir();
    const rules = join(d, ".claude", "rules");
    mkdirSync(rules, { recursive: true });
    writeFileSync(join(rules, "a.md"), "a");
    const first = findRuleFiles(d);
    expect(first.length).toBe(1);
    expect(findRuleFiles(d)).toBe(first);
    writeFileSync(join(rules, "b.md"), "b");
    const second = findRuleFiles(d);
    expect(second).not.toBe(first);
    expect(second.length).toBe(2);
  });
});
