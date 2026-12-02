// ralph-command.test.ts — B 組 /ralph-loop、/cancel-ralph 指令測試（對應 omo stop-continuation）
// 功能索引：
//   L15-L22  run()：以 fake state / reply 執行指定指令並回傳結果
//   L24-L40  指令名稱與 ralph-loop 重新啟動（omo 停止狀態 per-session，重新啟動後續作）
//   L41-L52  cancel-ralph 停止續作（omo：session 不再 idle 自動續作、狀態 per-session）
import { describe, expect, test } from "bun:test";
import { createContinuationState } from "./todo-continuation";
import { makeRalphCommands } from "./ralph-command";

const INVOKE = { sessionID: "s1", prompt: "/ralph-loop", delivery: { kind: "inbox" } } as never;

async function run(name: string) {
  const state = createContinuationState();
  const replies: Array<[string, string, unknown]> = [];
  const commands = makeRalphCommands(state, async (id, text, delivery) => { replies.push([id, text, delivery]); });
  const command = commands.find((c) => c.name === name)!;
  await command.execute(INVOKE);
  return { state, replies, commands };
}

describe("ralph commands", () => {
  test("registers ralph-loop and cancel-ralph", () => {
    const { commands } = { commands: makeRalphCommands(createContinuationState(), async () => {}) };
    expect(commands.map((c) => c.name)).toEqual(["ralph-loop", "cancel-ralph"]);
  });
  test("ralph-loop re-arms continuation for the session and says how to cancel", async () => {
    const state = createContinuationState();
    state.stop("s1");
    const replies: string[] = [];
    const commands = makeRalphCommands(state, async (_id, text) => { replies.push(text); });
    await commands.find((c) => c.name === "ralph-loop")!.execute(INVOKE);
    expect(state.isStopped("s1")).toBe(false);
    expect(replies.length).toBe(1);
    expect(replies[0]).toContain("idle");
    expect(replies[0]).toContain("/cancel-ralph");
  });
  test("cancel-ralph stops idle continuation for the session", async () => {
    const { state, replies } = await run("cancel-ralph");
    expect(state.isStopped("s1")).toBe(true);
    expect(replies.length).toBe(1);
    expect(replies[0][0]).toBe("s1");
    expect(replies[0][1]).toContain("cancelled");
    expect(replies[0][1]).toContain("not auto-continue");
    expect(replies[0][2]).toEqual({ kind: "inbox" });
  });
});
