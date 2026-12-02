// tk-command.ts — 功能：
//   makeTkToggleCommands：每個功能一個 /tk:<feature> 切換指令（輸入一次切換一次）    L8-L18
import type { CommandDefinition, CommandInvocation } from "./types";
import { FEATURES, type FlagStore } from "./flags";

type Reply = (sessionID: string, text: string, delivery: CommandInvocation["delivery"]) => Promise<void>;

export function makeTkToggleCommands(store: FlagStore, reply: Reply): CommandDefinition[] {
  return Object.values(FEATURES).map((f) => ({
    name: `tk:${f.key}`,
    description: `切換 ${f.key}（${f.description}）；輸入一次切換一次`,
    async execute(inv: CommandInvocation) {
      const next = !store.get(f.key);
      store.set(f.key, next);
      await reply(inv.sessionID, `${f.key}: ${next ? "on" : "off"}`, inv.delivery);
    },
  }));
}
