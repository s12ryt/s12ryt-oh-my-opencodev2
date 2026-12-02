// ralph-command.ts — B 組 /ralph-loop、/cancel-ralph（omo stop-continuation 的 V2 版）
// 功能索引：
//   L8-L11  Reply / 參數型別
//   L13-L30 makeRalphCommands(state, reply)：兩個 CommandDefinition
//     ralph-loop    → state.start(sessionID)，回覆已重新啟動 idle 續作
//     cancel-ralph  → state.stop(sessionID)，回覆本 session 不再 idle 自動續作（per-session）
import type { CommandDefinition, CommandInvocation } from "./types";
import type { ContinuationState } from "./todo-continuation";

type Reply = (sessionID: string, text: string, delivery: CommandInvocation["delivery"]) => Promise<void>;
export type RalphState = Pick<ContinuationState, "start" | "stop">;

export function makeRalphCommands(state: RalphState, reply: Reply): CommandDefinition[] {
  return [
    {
      name: "ralph-loop",
      description: "重新啟動本 session 的 idle 續作：todo 未完成時自動繼續",
      async execute(inv) {
        state.start(inv.sessionID);
        await reply(inv.sessionID, "[ralph] loop armed: when this session goes idle with incomplete todos, it will auto-continue. Stop with /cancel-ralph.", inv.delivery);
      },
    },
    {
      name: "cancel-ralph",
      description: "停止本 session 的 idle 自動續作",
      async execute(inv) {
        state.stop(inv.sessionID);
        await reply(inv.sessionID, "[ralph] loop cancelled. This session will not auto-continue when idle; you can continue manually when ready. The stop state is per-session and clears when the session ends.", inv.delivery);
      },
    },
  ];
}
