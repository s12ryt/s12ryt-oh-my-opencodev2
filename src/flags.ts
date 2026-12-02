// flags.ts — 功能：
//   FEATURES / FeatureKey：可開關功能清單                 L9-L13
//   parseTk：解析 /tk 參數 → status | set | error          L17-L28
//   createFlagStore：以 JSON 檔持久化開關（R2 stat 快取）        L36-L64
//   formatStatus：組狀態文字                              L66-L70
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const FEATURES = {
  inject: { key: "inject", description: "README / AGENTS / rules 注入" },
  todoNudge: { key: "todoNudge", description: "todo 催促" },
} as const;
export type FeatureKey = keyof typeof FEATURES;

export type TkCommand =
  | { kind: "status" }
  | { kind: "set"; feature: FeatureKey; value: boolean }
  | { kind: "error"; message: string };

export function parseTk(input: string): TkCommand {
  const parts = input.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0 || (parts.length === 1 && /^status$/i.test(parts[0]))) return { kind: "status" };
  const [name, value] = parts;
  if (parts.length !== 2) return { kind: "error", message: "usage: /tk <feature> on|off | status" };
  const feature = Object.keys(FEATURES).find((k) => k.toLowerCase() === name.toLowerCase());
  if (!feature) return { kind: "error", message: `unknown feature: ${name}` };
  if (!/^(on|off)$/i.test(value)) return { kind: "error", message: "value must be on or off" };
  return { kind: "set", feature: feature as FeatureKey, value: /^on$/i.test(value) };
}

export interface FlagStore {
  get(key: FeatureKey): boolean;
  set(key: FeatureKey, value: boolean): void;
}

export function createFlagStore(file: string): FlagStore {
  // R2：以 stat（mtime / size / ctime）為 key 快取解析結果，檔案未變時不重讀
  let cache: { key: string; data: Record<string, boolean> } | undefined;
  const read = (): Record<string, boolean> => {
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(file);
    } catch {
      cache = undefined;
      return {};
    }
    const key = `${st.mtimeMs}:${st.size}:${st.ctimeMs}`;
    if (cache?.key === key) return cache.data;
    try {
      cache = { key, data: JSON.parse(readFileSync(file, "utf8")) };
    } catch {
      cache = { key, data: {} };
    }
    return cache.data;
  };
  const all = () => ({ inject: true, todoNudge: true, ...read() });
  return {
    get: (key) => all()[key] === true,
    set(key, value) {
      if (!(key in FEATURES)) throw new Error(`unknown feature: ${key}`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ ...all(), [key]: value }, null, 2));
      cache = undefined;
    },
  };
}

export function formatStatus(store: Pick<FlagStore, "get">): string {
  return Object.values(FEATURES)
    .map((f) => `${f.key}: ${store.get(f.key) ? "on" : "off"} — ${f.description}`)
    .join("\n");
}
