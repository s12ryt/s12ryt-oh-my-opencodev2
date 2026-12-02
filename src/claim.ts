// claim.ts — claimOnce(dir, key, ttlMs)：以檔案獨佔建立（wx）實作跨程序 / 跨實例的單次宣告
// L10-L26 claimOnce
import { closeSync, mkdirSync, openSync, statSync, unlinkSync, writeSync } from "node:fs";
import { join } from "node:path";

const safe = (key: string) => key.replace(/[^a-zA-Z0-9_-]/g, "_");

export function claimOnce(dir: string, key: string, ttlMs: number): boolean {
  try { mkdirSync(dir, { recursive: true }); } catch { /* 已存在 */ }
  const file = join(dir, safe(key));
  const create = () => {
    try {
      const fd = openSync(file, "wx");
      writeSync(fd, String(Date.now()));
      closeSync(fd);
      return true;
    } catch {
      return false;
    }
  };
  if (create()) return true;
  try {
    if (Date.now() - statSync(file).mtimeMs < ttlMs) return false;
    unlinkSync(file);
  } catch {
    return false;
  }
  return create();
}