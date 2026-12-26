// prompt.ts — todo 續作提示（原版文字逐字）
// 索引：L6-L15 CONTINUATION_PROMPT / L16-L20 buildContinuationPrompt / L22-L24 INTERNAL_INITIATOR_MARKER / L25-L29 withInternalMarker / L30-L32 isInternalSystemDirective

import type { Todo } from "./todo";

export const CONTINUATION_PROMPT = `[SYSTEM DIRECTIVE: OH-MY-OPENCODE - TODO CONTINUATION]

Incomplete tasks remain in your todo list. Continue working on the next pending task.

- Proceed without asking for permission
- Mark each task complete when finished
- Do not stop until all tasks are done
If you believe all work is already complete, the system is questioning your completion claim. Critically re-examine each todo item from a skeptical perspective, verify the work was actually done correctly, and update the todo list accordingly.`;

/** 原版注入文字：prompt + 進度 + 未完成清單（不含 completed / cancelled）。 */
export function buildContinuationPrompt(todos: Todo[]): string {
  const open = todos.filter((t) => t.status !== "completed" && t.status !== "cancelled");
  const list = open.map((t) => `- [${t.status}] ${t.content}`).join("\n");
  return `${CONTINUATION_PROMPT}\n\n[Status: ${todos.length - open.length}/${todos.length} completed, ${open.length} remaining]\n\nRemaining tasks:\n${list}`;
}

export const INTERNAL_INITIATOR_MARKER = "<!-- OMO_INTERNAL_INITIATOR -->";

/** 原版 text part 的結尾標記。 */
export function withInternalMarker(text: string): string {
  return `${text}\n${INTERNAL_INITIATOR_MARKER}`;
}

/** 原版 isSystemDirective：允許前導 ultrawork / ulw 關鍵字。 */
export function isInternalSystemDirective(text: string): boolean {
  return text.replace(/^\s*(?:ultrawork|ulw)\s+/i, "").trimStart().startsWith("[SYSTEM DIRECTIVE: OH-MY-OPENCODE");
}
