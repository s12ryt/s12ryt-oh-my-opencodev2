// 功能索引
// L11-L29  readFlags：依 stat（mtime + size）快取，檔案未變不重讀（R10）；缺檔 / 損壞回 undefined
// L32-L35  statusLine：組成 "omo-v2 | key:on|off" 一行狀態列文字

import { readFileSync, statSync } from "node:fs";

export type Flags = Record<string, boolean>;

let cache: { file: string; key: string; data: Flags | undefined } | undefined;

export function readFlags(file: string): Flags | undefined {
  let key: string;
  try {
    const s = statSync(file);
    key = `${s.mtimeMs}:${s.size}`;
  } catch {
    cache = undefined;
    return undefined;
  }
  if (cache && cache.file === file && cache.key === key) return cache.data;
  let data: Flags | undefined;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    data = typeof parsed === "object" && parsed !== null ? (parsed as Flags) : undefined;
  } catch {
    data = undefined;
  }
  cache = { file, key, data };
  return data;
}

export function statusLine(flags: Flags | undefined): string {
  const parts = Object.entries(flags ?? {}).map(([key, value]) => `${key}:${value ? "on" : "off"}`);
  return ["omo-v2", ...parts].join(" | ");
}
