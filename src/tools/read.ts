// A1 read 行號前綴：覆蓋內建 read，輸出每行 `N: ` 前綴（供 hashline edit 直接比對）
// A4 readImageResizer：圖片超過 maxImageBytes → 縮檔到 .omo-v2/images，以 file content 回傳
// L17-L21 numberLines：逐行加上 1-based 行號
// L23-L31 ReadOptions / ReadTool 介面
// L33-L57 makeReadTool：文字 → 行號輸出；圖片 → 先 stat 判斷是否需縮檔（R12），需縮才讀入 buffer
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { IMAGE_EXT, imageMime, resizeImage, shouldResize } from "../hooks/image";

export function numberLines(text: string): string {
  const body = text.endsWith("\n") ? text.slice(0, -1) : text;
  if (body === "") return "";
  return body.split("\n").map((l, i) => `${i + 1}: ${l}`).join("\n");
}

export interface ReadOptions {
  maxImageBytes?: number;
  maxDim?: number;
  imageCacheDir?: string;
}

export type FileContent = { type: "file"; uri: string; mime: string; name?: string };
export interface ReadTool<I = { filePath: string }> {
  name: string;
  description: string;
  input: object;
  execute(
    input: I,
    context: unknown,
  ): Promise<{ title: string; output?: string; content?: FileContent[]; metadata: Record<string, unknown> }>;
}

export function makeReadTool(options: ReadOptions = {}): ReadTool {
  const maxImageBytes = options.maxImageBytes ?? 1_000_000;
  const maxDim = options.maxDim ?? 1568;
  const cacheDir = options.imageCacheDir ?? join(process.cwd(), ".omo-v2", "images");
  return {
    name: "read",
    description: "讀取檔案內容，每行帶 `N: ` 行號前綴；可貼進 edit 的 oldString 直接比對；圖片過大會自動縮小",
    input: { type: "object", properties: { filePath: { type: "string" } }, required: ["filePath"] },
    async execute(input) {
      const filePath = input.filePath;
      if (IMAGE_EXT.test(filePath)) {
        const bytes = statSync(filePath).size;
        if (!shouldResize(bytes, maxImageBytes)) {
          return { title: filePath, content: [{ type: "file", uri: filePath, mime: imageMime(filePath), name: basename(filePath) }], metadata: { filePath, bytes, resized: false } };
        }
        const buf = readFileSync(filePath);
        const { data, mime } = await resizeImage(buf, maxDim);
        mkdirSync(cacheDir, { recursive: true });
        const uri = join(cacheDir, `${createHash("sha1").update(data).digest("hex")}.${mime === "image/png" ? "png" : "jpg"}`);
        writeFileSync(uri, data);
        return { title: filePath, content: [{ type: "file", uri, mime, name: basename(filePath) }], metadata: { filePath, bytes, resizedBytes: data.length, resized: true } };
      }
      const numbered = numberLines(readFileSync(filePath, "utf8"));
      return { title: filePath, output: numbered, metadata: { filePath, lines: numbered === "" ? 0 : numbered.split("\n").length } };
    },
  };
}
