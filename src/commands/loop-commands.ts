// 續作與 ralph 指令（原版三個內建指令：送 prompt 範本給 agent，並同步停止 / 啟動對應機制）。
// 索引：L9-L13 LoopCommandsOptions / L15-L16 promptText / L18-L53 makeLoopCommands（stop-continuation → ralph-loop → cancel-ralph）
import type { ContinuationStates } from "../continuation/state";
import { commandArguments, parseRalphLoopArguments } from "../ralph/arguments";
import type { RalphLoop } from "../ralph/loop";
import type { CommandDefinition, Reply } from "../types";
import { CANCEL_RALPH_TEMPLATE, RALPH_LOOP_TEMPLATE, STOP_CONTINUATION_TEMPLATE, wrapCommandInstruction } from "./templates";

type LoopCommandsOptions = {
  states: Pick<ContinuationStates, "start" | "stop">;
  ralph: Pick<RalphLoop, "startLoop" | "cancelLoop">;
  reply: Reply;
};

const promptText = (prompt: unknown): string =>
  typeof prompt === "string" ? prompt : ((prompt as { text?: string } | undefined)?.text ?? "");

export function makeLoopCommands(o: LoopCommandsOptions): CommandDefinition[] {
  return [
    {
      name: "stop-continuation",
      description: "(builtin) Stop all continuation mechanisms (ralph loop, todo continuation, boulder) for this session",
      async execute(input) {
        o.states.stop(input.sessionID);
        o.ralph.cancelLoop(input.sessionID);
        await o.reply(input.sessionID, wrapCommandInstruction(STOP_CONTINUATION_TEMPLATE), input.delivery);
      },
    },
    {
      name: "ralph-loop",
      description: "(builtin) Start self-referential development loop until completion",
      async execute(input) {
        const args = commandArguments(promptText(input.prompt), "ralph-loop");
        const parsed = parseRalphLoopArguments(args);
        o.states.start(input.sessionID);
        o.ralph.startLoop(input.sessionID, parsed.prompt, {
          maxIterations: parsed.maxIterations,
          completionPromise: parsed.completionPromise,
          strategy: parsed.strategy,
        });
        await o.reply(input.sessionID, `${wrapCommandInstruction(RALPH_LOOP_TEMPLATE)}\n\n<user-task>\n${args}\n</user-task>`, input.delivery);
      },
    },
    {
      name: "cancel-ralph",
      description: "(builtin) Cancel active Ralph Loop",
      async execute(input) {
        o.ralph.cancelLoop(input.sessionID);
        await o.reply(input.sessionID, wrapCommandInstruction(CANCEL_RALPH_TEMPLATE), input.delivery);
      },
    },
  ];
}
