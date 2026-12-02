// npm（registry.npmjs.org）發佈工作流契約測試（T14）
//  L10-L14 讀檔 helper：workflow YAML 可解析、package.json 版本
//  L16-L24 觸發與 secret：Release published + 手動觸發、NPM_TOKEN、不使用 GITHUB_TOKEN 發 npm
//  L26-L34 發佈步驟：版本與 tag 一致、bun test + tsc、npm publish --access public 到 registry.npmjs.org、發佈後 npm view 驗證
//  L36-L40 README.md：NPM_TOKEN 建立與填寫說明
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const wf = read(".github/workflows/npm-publish.yml");
const pkg = JSON.parse(read("package.json")) as Record<string, any>;
const readme = read("README.md");

describe("npm-publish.yml (triggers + secret)", () => {
  it("is valid YAML and triggers on Release published and manual dispatch", () => {
    const doc = Bun.YAML.parse(wf) as { on: Record<string, unknown> };
    expect(Object.keys(doc.on).sort()).toEqual(["release", "workflow_dispatch"]);
    expect(doc.on.release).toEqual({ types: ["published"] });
  });
  it("uses a repository secret NPM_TOKEN instead of GITHUB_TOKEN", () => {
    expect(wf).toContain("${{ secrets.NPM_TOKEN }}");
    expect(wf).not.toContain("secrets.GITHUB_TOKEN");
  });
});

describe("npm-publish.yml (publish steps)", () => {
  it("checks the tag matches package.json version and runs tests before publishing", () => {
    expect(wf).toContain("GITHUB_REF_NAME");
    expect(wf).toContain("bun test");
    expect(wf).toContain("tsc --noEmit");
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
  it("publishes the scoped package publicly to registry.npmjs.org and verifies it", () => {
    expect(wf).toContain("https://registry.npmjs.org");
    expect(wf).toMatch(/registry-url:\s*https:\/\/registry\.npmjs\.org/);
    expect(wf).toMatch(/npm publish[^\n]*--access public/);
    expect(wf).not.toContain("npm.pkg.github.com");
    expect(wf).toContain("npm view");
    expect(wf).toContain(`${pkg.name}@`);
  });
  it("tolerates npm staging the first publish of a new package (notice instead of failure)", () => {
    expect(wf).toContain("Staged Packages");
    expect(wf).toContain("npm stage list");
    expect(wf).toContain("::notice");
  });
});

describe("README.md (npm publish docs)", () => {
  it("documents how to create NPM_TOKEN and where to fill it in", () => {
    expect(readme).toContain("NPM_TOKEN");
    expect(readme).toContain("Access Tokens");
    expect(readme).toContain("## 發布到 npm");
  });
});
