// A4 readImageResizer：圖片超過 bytes 閾值 → 長邊縮到 maxDim，格式沿用輸入
// L9-L11 shouldResize：bytes 閾值判斷
// L13-L31 resizeImage：sharp 延遲載入（R1）後縮放；png → png，其餘 → jpeg
export const IMAGE_EXT = /\.(png|jpe?g|webp|gif|tiff?)$/i;

export function shouldResize(byteLength: number, maxBytes: number): boolean {
  return byteLength > maxBytes;
}

type Sharp = typeof import("sharp").default;
let sharpLoading: Promise<Sharp> | undefined;
const loadSharp = () => (sharpLoading ??= import("sharp").then((m) => m.default));

export async function resizeImage(buf: Buffer, maxDim: number): Promise<{ data: Buffer; mime: string }> {
  const sharp = await loadSharp();
  const img = sharp(buf, { failOn: "none" });
  const meta = await img.metadata();
  const longest = Math.max(meta.width ?? 0, meta.height ?? 0);
  const scale = Math.min(1, maxDim / (longest || 1));
  const resized = img.resize(Math.max(1, Math.round((meta.width ?? 1) * scale)));
  if (meta.format === "png") return { data: await resized.png().toBuffer(), mime: "image/png" };
  return { data: await resized.jpeg({ quality: 85 }).toBuffer(), mime: "image/jpeg" };
}

export const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", tif: "image/tiff", tiff: "image/tiff",
};

export function imageMime(filePath: string): string {
  return MIME[filePath.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
}
