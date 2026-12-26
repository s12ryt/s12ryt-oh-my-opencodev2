// prompt.ts — todo 續作提示（原版文字逐字）
// 索引：L6-L15 CONTINUATION_PROMPT / L16-L20 buildContinuationPrompt / L22-L23 INTERNAL_PROMPT_METADATA / L25-L29 isInternalInjection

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

/** 外掛自己注入的提示所帶的 metadata：V2 的續作提示以 user 訊息送出（原版是內部 text part），靠它與真人輸入區分。 */
export const INTERNAL_PROMPT_METADATA = { omo_internal_initiator: true } as const;

/** 原版以 synthetic 旗標或文字標記辨認內部訊息；V2 的 user 訊息在 TUI 以純文字顯示，改看 metadata。 */
export function isInternalInjection(payload: unknown): boolean {
  const metadata = (payload as { metadata?: { omo_internal_initiator?: unknown } } | null | undefined)?.metadata;
  return metadata?.omo_internal_initiator === true;
}
