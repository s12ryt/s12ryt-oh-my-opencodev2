// tui-runtime.test.ts — TUI 入口必須使用 host 提供的 OpenTUI Solid 執行期
//  L10  讀取 src/tui.ts 原始碼
//  L12-L15 案例 1：不得 import solid-js/h/*（Solid 的 DOM runtime；TUI 行程沒有 Element → slot crash）
//  L17-L20 案例 2：jsx 必須來自 @opentui/solid（host 載入 TUI 外掛時把它別名到自身副本）
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(import.meta.dir, "..", "src", "tui.ts"), "utf8");

describe("tui runtime", () => {
  it("never imports the DOM jsx runtime (solid-js/h/*): the TUI process has no Element", () => {
    expect(src).not.toMatch(/solid-js\/h\//);
  });

  it("takes jsx from the OpenTUI solid runtime aliased by the host", () => {
    expect(src).toMatch(/from\s+["']@opentui\/solid(?:\/jsx-runtime)?["']/);
  });
});
