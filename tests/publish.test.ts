// 發佈設定契約測試（T13：GitHub Packages 自動發布）
//  L10-L24 package.json：scoped 名稱、非 private、publishConfig.registry、files、license、repository
//  L26-L38 .github/workflows/ci.yml：release 觸發、publish job needs verify、packages: write、版本與 tag 一致檢查、npm publish
//  L40-L45 src/.npmignore：發佈內容排除測試檔
//  L47-L52 README.md：GitHub Packages 安裝與發佈章節
import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const pkg = JSON.parse(read("package.json")) as Record<string, any>;
const ci = read(".github/workflows/ci.yml");
const readme = read("README.md");

describe("package.json (publish metadata)", () => {
  it("uses a GitHub Packages scoped name and is publishable", () => {
    expect(pkg.name).toBe("@s12ryt/oh-my-opencodev2");
    expect(pkg.private).not.toBe(true);
    expect(pkg.publishConfig?.registry).toBe("https://npm.pkg.github.com");
    expect(pkg.license).toBe("MIT");
    expect(String(pkg.repository?.url)).toContain("github.com/s12ryt/s12ryt-oh-my-opencodev2");
  });
  it("ships only runtime sources", () => {
    expect(Array.isArray(pkg.files) && pkg.files.includes("src")).toBe(true);
    expect(existsSync(join(root, "src/.npmignore"))).toBe(true);
    expect(read("src/.npmignore")).toContain("*.test.ts");
  });
});

describe("ci.yml (release-triggered publish)", () => {
  it("triggers on GitHub Release published", () => {
    expect(ci).toMatch(/release:\s*\n\s*types:\s*\[published\]/);
  });
  it("publish job needs verify and writes packages", () => {
    expect(ci).toMatch(/\n\s{2}publish:\s*\n/);
    expect(ci).toMatch(/needs:\s*verify/);
    expect(ci).toMatch(/packages:\s*write/);
    expect(ci).toMatch(/npm\.pkg\.github\.com/);
  });
  it("checks tag matches package.json version before npm publish", () => {
    expect(ci).toContain("GITHUB_REF_NAME");
    expect(ci).toContain("npm publish");
  });
});

describe("README.md (install + publish docs)", () => {
  it("documents GitHub Packages install and release flow", () => {
    expect(readme).toContain("npm.pkg.github.com");
    expect(readme).toContain("read:packages");
    expect(readme).toContain("## 發布");
  });
});
