// 檔案標註
// L8-L12  statusBlock：系統提示狀態列文字
// L14-L26 attachStatus：session context hook 推入狀態列
// L28-L37 rpcDefinition / rpcHandlers：供 TUI 查詢的 RPC 合約與處理器

import { formatStatus, type FlagStore } from "./flags";

export type StatusStore = Pick<FlagStore, "get">;
export const RPC_ID = "s12ryt-omo-v2";
const HEADER = "[s12ryt-omo-v2 status]";

export function statusBlock(store: StatusStore): string {
  return HEADER + "\n" + formatStatus(store);
}

export async function attachStatus(session: { hook(name: string, fn: (e: any) => void): Promise<{ dispose(): void }> }, store: StatusStore) {
  return session.hook("context", (e) => {
    e.system.push({ type: "text", text: statusBlock(store) });
  });
}

export function rpcDefinition() {
  return {
    id: RPC_ID,
    methods: { status: { input: { type: "object" }, output: { type: "object" } } },
    events: {},
  };
}

export function rpcHandlers(store: StatusStore) {
  return { status: async () => ({ text: formatStatus(store) }) };
}
