// runtime-deps.test.ts — 發布後的執行期依賴守門
//  L12-L18 常數與工具：讀 package.json、host 載入外掛時別名到自身副本的套件、走訪 src/（排除 *.test.ts）、抽出裸 import 的套件名
//  L20-L23 案例 1：host 提供的套件（@opentui/*、solid-js）不打包進 dependencies，只留在 devDependencies 供型別檢查
//  L25-L30 案例 2：src/ 內所有裸 import 都必須是 dependencies，否則必須是 host 提供且列於 devDependencies（相對路徑與 node: 內建除外）
import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type Pkg = { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
const pkg = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8")) as Pkg;
const root = join(import.meta.dir, "..", "src");
const HOST_PROVIDED = ["@opentui/", "solid-js"];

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

const isHostProvided = (name: string) => HOST_PROVIDED.some((p) => name === p || name.startsWith(p));

describe("runtime dependencies", () => {
  it("does not ship host-provided packages (opentui / solid-js) as dependencies", () => {
    const shipped = Object.keys(pkg.dependencies ?? {}).filter(isHostProvided);
    expect(shipped).toEqual([]);
  });

  it("every bare import under src/ is a dependency or a host-provided devDependency", () => {
    const missing = [...new Set(sources(root).flatMap(bareSpecifiers))].filter(
      (n) => !pkg.dependencies?.[n] && !(isHostProvided(n) && pkg.devDependencies?.[n]),
    );
    expect(missing).toEqual([]);
  });
});
