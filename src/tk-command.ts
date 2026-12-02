// tk-command.ts — 功能：
//   promptText：從 PromptInput.Prompt 抽出純文字                L8-L14
//   makeTkCommand：/tk 指令（status / set / error → reply）      L17-L32
import type { CommandDefinition, CommandInvocation } from "./types";
import { formatStatus, parseTk, type FlagStore } from "./flags";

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
