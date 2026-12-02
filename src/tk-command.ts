// tk-command.ts — 功能：
//   promptText：從 PromptInput.Prompt 抽出純文字                                  L10-L15
//   makeTkCommand：/tk 指令（status / <feature> on|off / error → reply）           L17-L30
//   makeTkToggleCommands：每個功能一個 /tk:<feature> 切換指令（輸入一次切換一次）    L32-L42
import type { CommandDefinition, CommandInvocation } from "./types";
import { FEATURES, formatStatus, parseTk, type FlagStore } from "./flags";

type Reply = (sessionID: string, text: string, delivery: CommandInvocation["delivery"]) => Promise<void>;

export function promptText(prompt: unknown): string {
  const part = (p: unknown) => (p && typeof p === "object" && "text" in p ? String((p as { text: unknown }).text) : "");
  if (typeof prompt === "string") return prompt;
  if (Array.isArray(prompt)) return prompt.map(part).join(" ");
  return part(prompt);
}

export function makeTkCommand(store: FlagStore, reply: Reply): CommandDefinition {
  return {
    name: "tk",
    description: "功能開關：/tk <feature> on|off | status",
    async execute(inv: CommandInvocation) {
      const cmd = parseTk(promptText(inv.prompt).replace(/^\s*\/?tk\b/i, "").trim());
      const out =
        cmd.kind === "status" ? formatStatus(store)
        : cmd.kind === "error" ? cmd.message
        : (store.set(cmd.feature, cmd.value), `${cmd.feature}: ${cmd.value ? "on" : "off"}`);
      await reply(inv.sessionID, out, inv.delivery);
    },
  };
}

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
