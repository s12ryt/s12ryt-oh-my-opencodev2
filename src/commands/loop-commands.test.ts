// 原版指令範本與續作指令測試（stop-continuation 對齊 5.1.30，ralph 指令對齊 oh-my-opencode 4.0.0）
// 索引：L14-L94 四個範本逐字 / L96-L99 wrapCommandInstruction / L102-L125 makeLoopCommands 假物件 / L126-L134 stop-continuation / L136-L144 ralph-loop / L146-L154 cancel-ralph
import { describe, expect, test } from "bun:test";
import {
  CANCEL_RALPH_TEMPLATE,
  RALPH_CONTINUATION_PROMPT,
  RALPH_LOOP_TEMPLATE,
  STOP_CONTINUATION_TEMPLATE,
  wrapCommandInstruction,
} from "./templates";
import { makeLoopCommands } from "./loop-commands";

describe("original command templates", () => {
  test("keeps the four prompt templates verbatim", () => {
    expect(STOP_CONTINUATION_TEMPLATE).toBe(
      [
        "Stop all continuation mechanisms for the current session.",
        "",
        "This command will:",
        "1. Stop the todo-continuation-enforcer from automatically continuing incomplete tasks",
        "2. Cancel any active Ralph Loop",
        "3. Clear the active Goal for this session",
        "4. Clear the boulder state for the current project",
        "",
        "After running this command:",
        "- The session will not auto-continue when idle",
        "- You can manually continue work when ready",
        "- The stop state is per-session and clears when the session ends",
        "",
        "Use this when you need to pause automated continuation and take manual control.",
      ].join("\n"),
    );
    expect(RALPH_LOOP_TEMPLATE).toBe(
      [
        "You are starting a Ralph Loop - a self-referential development loop that runs until task completion.",
        "",
        "## How Ralph Loop Works",
        "",
        "1. You will work on the task continuously",
        "2. When you believe the task is FULLY complete, output: `<promise>{{COMPLETION_PROMISE}}</promise>`",
        "3. If you don't output the promise, the loop will automatically inject another prompt to continue",
        "4. Maximum iterations: Configurable (default 100)",
        "",
        "## Rules",
        "",
        "- Focus on completing the task fully, not partially",
        "- Don't output the completion promise until the task is truly done",
        "- Each iteration should make meaningful progress toward the goal",
        "- If stuck, try different approaches",
        "- Use todos to track your progress",
        "",
        "## Exit Conditions",
        "",
        "1. **Completion**: Output your completion promise tag when fully complete",
        "2. **Max Iterations**: Loop stops automatically at limit",
        "3. **Cancel**: User runs `/cancel-ralph` command",
        "",
        "## Your Task",
        "",
        "Parse the arguments below and begin working on the task. The format is:",
        '`"task description" [--completion-promise=TEXT] [--max-iterations=N] [--strategy=reset|continue]`',
        "",
        'Default completion promise is "DONE" and default max iterations is 100.',
      ].join("\n"),
    );
    expect(CANCEL_RALPH_TEMPLATE).toBe(
      [
        "Cancel the currently active Ralph Loop.",
        "",
        "This will:",
        "1. Stop the loop from continuing",
        "2. Clear the loop state file",
        "3. Allow the session to end normally",
        "",
        "Check if a loop is active and cancel it. Inform the user of the result.",
      ].join("\n"),
    );
    expect(RALPH_CONTINUATION_PROMPT).toBe(
      [
        "[SYSTEM DIRECTIVE: OH-MY-OPENCODE - RALPH LOOP {{ITERATION}}/{{MAX}}]",
        "",
        "Your previous attempt did not output the completion promise. Continue working on the task.",
        "",
        "IMPORTANT:",
        "- Review your progress so far",
        "- Continue from where you left off",
        "- When FULLY complete, output: <promise>{{PROMISE}}</promise>",
        "- Do not stop until the task is truly done",
        "",
        "Original task:",
        "{{PROMPT}}",
      ].join("\n"),
    );
  });

  test("wraps a template in command-instruction tags", () => {
    expect(wrapCommandInstruction("do it")).toBe("<command-instruction>\ndo it\n</command-instruction>");
  });
});

describe("makeLoopCommands", () => {
  function harness() {
    const calls: string[] = [];
    const states = {
      start: (id: string) => void calls.push(`start:${id}`),
      stop: (id: string) => void calls.push(`stop:${id}`),
    };
    const ralph = {
      startLoop: (id: string, prompt: string, o?: object) => {
        calls.push(`loop:${id}:${prompt}:${JSON.stringify(o ?? {})}`);
        return true;
      },
      cancelLoop: (id: string) => {
        calls.push(`cancel:${id}`);
        return true;
      },
    };
    const reply = async (id: string, text: string, delivery: unknown) =>
      void calls.push(`reply:${id}:${text}:${JSON.stringify(delivery)}`);
    const commands = makeLoopCommands({ states, ralph, reply });
    const run = (name: string, text: string) =>
      commands.find((c) => c.name === name)!.execute({ sessionID: "ses_1", prompt: { text }, delivery: { kind: "inbox" } } as never);
    return { calls, commands, run };
  }

  test("registers the three original commands with their descriptions", () => {
    const { commands } = harness();
    expect(commands.map((c) => c.name)).toEqual(["stop-continuation", "ralph-loop", "cancel-ralph"]);
    expect(commands.map((c) => c.description)).toEqual([
      "(builtin) Stop all continuation mechanisms (ralph loop, todo continuation, boulder) for this session",
      "(builtin) Start self-referential development loop until completion",
      "(builtin) Cancel active Ralph Loop",
    ]);
  });

  test("stop-continuation stops the todo continuation, cancels the loop and sends the original template", async () => {
    const { calls, run } = harness();
    await run("stop-continuation", "/stop-continuation");
    expect(calls).toEqual([
      "stop:ses_1",
      "cancel:ses_1",
      `reply:ses_1:${wrapCommandInstruction(STOP_CONTINUATION_TEMPLATE)}:{"kind":"inbox"}`,
    ]);
  });

  test("ralph-loop arms the loop with the parsed arguments and wraps the original template with the user task", async () => {
    const { calls, run } = harness();
    await run("ralph-loop", '/ralph-loop "fix the login flow" --max-iterations=3');
    expect(calls).toEqual([
      "start:ses_1",
      'loop:ses_1:fix the login flow:{"maxIterations":3}',
      `reply:ses_1:${wrapCommandInstruction(RALPH_LOOP_TEMPLATE)}\n\n<user-task>\n"fix the login flow" --max-iterations=3\n</user-task>:{"kind":"inbox"}`,
    ]);
  });

  test("cancel-ralph cancels the loop and sends the original template", async () => {
    const { calls, run } = harness();
    await run("cancel-ralph", "cancel the loop");
    expect(calls).toEqual(["cancel:ses_1", `reply:ses_1:${wrapCommandInstruction(CANCEL_RALPH_TEMPLATE)}:{"kind":"inbox"}`]);
  });
});
