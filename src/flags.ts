// flags.ts — 功能：
//   FEATURES / FeatureKey：可開關功能清單（key 供設定檔與 /tk；label / description 顯示在側欄與對話框）   L8-L12
//   createFlagStore：以 JSON 檔持久化開關（R2 stat 快取）        L19-L49
//   formatStatus：組狀態文字                              L51-L54
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export const FEATURES = {
  inject: { key: "inject", label: "讀檔自動附上 README", description: "agent 第一次讀檔時，自動把專案的 README / AGENTS / 規則檔內容一起附上" },
  todoNudge: { key: "todoNudge", label: "todo 自動續作", description: "agent 停下來但還有未完成的 todo 時，倒數 2 秒後自動提醒它繼續" },
} as const;
export type FeatureKey = keyof typeof FEATURES;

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
    .map((f) => `${f.key}: ${store.get(f.key) ? "on" : "off"} - ${f.description}`)
    .join("\n");
}
