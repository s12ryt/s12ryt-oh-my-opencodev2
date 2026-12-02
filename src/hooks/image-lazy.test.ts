// R1 sharp 延遲載入：image.ts 不得在模組頂層靜態 import sharp（啟動足跡）
// L7-L10 原始碼檢查：無靜態 `import ... from "sharp"`
// L12-L15 行為檢查：模組可載入且 resizeImage 仍為函式（真正載入發生於呼叫時）
import { readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";

const src = readFileSync(new URL("./image.ts", import.meta.url), "utf8");
const image = await import("./image");

describe("sharp lazy loading", () => {
  it("has no static import of sharp", () => {
    expect(src).not.toMatch(/^import\s[^;]*from\s["']sharp["']/m);
  });
  it("still exposes resizeImage without touching sharp", () => {
    expect(typeof image.resizeImage).toBe("function");
  });
});
