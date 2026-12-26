// 原版指令與 ralph 續作 prompt 範本（逐字移植：stop-continuation 5.1.30、其餘 oh-my-opencode 4.0.0）。
// 索引：L3-L18 STOP_CONTINUATION_TEMPLATE / L20-L50 RALPH_LOOP_TEMPLATE / L52-L61 CANCEL_RALPH_TEMPLATE / L63-L76 RALPH_CONTINUATION_PROMPT / L78-L80 wrapCommandInstruction
export const STOP_CONTINUATION_TEMPLATE = [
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
].join("\n");

export const RALPH_LOOP_TEMPLATE = [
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
].join("\n");

export const CANCEL_RALPH_TEMPLATE = [
  "Cancel the currently active Ralph Loop.",
  "",
  "This will:",
  "1. Stop the loop from continuing",
  "2. Clear the loop state file",
  "3. Allow the session to end normally",
  "",
  "Check if a loop is active and cancel it. Inform the user of the result.",
].join("\n");

export const RALPH_CONTINUATION_PROMPT = [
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
].join("\n");

export function wrapCommandInstruction(template: string): string {
  return `<command-instruction>\n${template}\n</command-instruction>`;
}
