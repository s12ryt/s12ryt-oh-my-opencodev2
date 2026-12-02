// runtime-deps.test.ts — 發布後的執行期依賴守門
//  L10-L16 常數與工具：讀 package.json、走訪 src/（排除 *.test.ts）、抽出裸 import 的套件名
//  L18-L23 案例 1：solid-js 必須在 dependencies（TUI 入口 src/tui.ts 執行期 import solid-js/h/jsx-runtime）
//  L25-L29 案例 2：src/ 內所有裸 import 都必須是 dependencies（相對路徑與 node: 內建除外）
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type Pkg = { dependencies?: Record<string, string> };
const pkg = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8")) as Pkg;
const root = join(import.meta.dir, "..", "src");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return name.endsWith(".ts") && !name.endsWith(".test.ts") ? [p] : [];
  });
}

function bareSpecifiers(file: string): string[] {
  const out: string[] = [];
  for (const m of readFileSync(file, "utf8").matchAll(/(?:from\s+|import\()\s*["']([^"']+)["']/g)) {
    const s = m[1];
    if (s.startsWith(".") || s.startsWith("node:")) continue;
    out.push(s.startsWith("@") ? s.split("/").slice(0, 2).join("/") : s.split("/")[0]);
  }
  return out;
}

describe("runtime dependencies", () => {
  it("declares solid-js as a runtime dependency (src/tui.ts imports solid-js/h/jsx-runtime)", () => {
    expect(pkg.dependencies?.["solid-js"]).toBeDefined();
  });

  it("every bare import under src/ resolves to a declared dependency", () => {
    const missing = [...new Set(sources(root).flatMap(bareSpecifiers))].filter((n) => !pkg.dependencies?.[n]);
    expect(missing).toEqual([]);
  });
});
