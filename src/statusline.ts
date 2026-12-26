// 功能索引
// L9-L11   imports
// L13-L14  型別：Flags / StatusItem
// L16-L37  readFlags：依 stat（mtime + size）快取，檔案未變不重讀（R10）；缺檔 / 損壞回 undefined
// L39-L41  statusItems：每個功能的名稱、說明與開關狀態（缺檔回退預設全 on）
// L43-L45  statusLine：組成 "omo-v2 | key:on|off" 一行狀態列文字
// L47-L54  toggleFlag：切換單一開關並寫回 flags.json（供 TUI 使用；server 端 stat 快取會自動看到變更）

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { FEATURES, type FeatureKey } from "./flags";

export type Flags = Record<string, boolean>;
export type StatusItem = { key: FeatureKey; label: string; description: string; on: boolean };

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

export function statusItems(flags: Flags | undefined): StatusItem[] {
  return Object.values(FEATURES).map((feature) => ({ key: feature.key, label: feature.label, description: feature.description, on: flags?.[feature.key] ?? true }));
}

export function statusLine(flags: Flags | undefined): string {
  return ["omo-v2", ...statusItems(flags).map((item) => `${item.key}:${item.on ? "on" : "off"}`)].join(" | ");
}

export function toggleFlag(file: string, key: FeatureKey): Flags {
  const current = readFlags(file);
  const defaults = Object.fromEntries(statusItems(undefined).map((item) => [item.key, item.on]));
  const next = { ...defaults, ...current, [key]: !(current?.[key] ?? true) };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(next, null, 2));
  return next;
}
