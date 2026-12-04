// A4 readImageResizer 測試
// L13-L16 shouldResize：閾值判斷
// L17-L22 resizeImage：長邊縮到 maxDim，格式沿用輸入（jpeg / png）
// L23-L38 makeReadTool 圖片路徑：超閾值 → 縮檔並以 file content 回傳；小圖原樣回傳
import { describe, expect, test } from "bun:test";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { makeReadTool, type FileContent } from "../tools/read";
import { resizeImage, shouldResize } from "../hooks/image";

const png = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#808080" } }).png().toBuffer();
const jpeg = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#808080" } }).jpeg().toBuffer();

describe("image resizer", () => {
  test("shouldResize threshold", () => {
    expect(shouldResize(100, 100)).toBe(false);
    expect(shouldResize(101, 100)).toBe(true);
  });
  test("resizeImage shrinks longest edge and keeps format", async () => {
    const pngOut = await resizeImage(await png(200, 100), 50);
    const pm = await sharp(pngOut.data).metadata();
    expect([pm.width, pm.height, pngOut.mime]).toEqual([50, 25, "image/png"]);
    const jpgOut = await resizeImage(await jpeg(100, 200), 50);
    const jm = await sharp(jpgOut.data).metadata();
    expect([jm.width, jm.height, jpgOut.mime]).toEqual([25, 50, "image/jpeg"]);
  });
  test("read tool resizes oversized images and returns file content", async () => {
    const d = mkdtempSync(join(tmpdir(), "omo-img-"));
    const p = join(d, "big.jpg");
    writeFileSync(p, await jpeg(4000, 3000));
    const r = await makeReadTool({ maxImageBytes: 1000, imageCacheDir: d }).execute({ filePath: p }, undefined);
    const file = (r.content as FileContent[])[0];
    expect(file?.type).toBe("file");
    if (file?.type !== "file") throw new Error("expected file content");
    const meta = await sharp(file.uri).metadata();
    expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(1568);
    expect(file.mime).toBe("image/jpeg");
    expect(statSync(file.uri).size).toBeLessThan(statSync(p).size);
  });
  test("read tool returns small images untouched", async () => {
    const d = mkdtempSync(join(tmpdir(), "omo-img-"));
    const p = join(d, "small.png");
    writeFileSync(p, await png(20, 20));
    const r = await makeReadTool({ maxImageBytes: 100_000, imageCacheDir: d }).execute({ filePath: p }, undefined);
    expect((r.content as FileContent[])[0]).toEqual({ type: "file", uri: p, mime: "image/png", name: "small.png" });
  });
});
