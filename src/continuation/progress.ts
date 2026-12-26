// progress.ts — 續作進度追蹤（原版 trackContinuationProgress / resetContinuationProgress）
// 索引：L8-L40 trackContinuationProgress / L42-L54 resetContinuationProgress

import type { SessionState } from "./state";
import { getTodoSnapshot, type Todo } from "./todo";

/** 首次不計；有進度即清空停滯；續作被回應卻無進度才 +1。 */
export function trackContinuationProgress(s: SessionState, incompleteCount: number, todos: Todo[]): { hasProgressed: boolean } {
  const first = s.lastIncompleteCount === undefined;
  const completed = todos.filter((t) => t.status === "completed").length;
  const snapshot = getTodoSnapshot(todos);
  const awaiting = s.awaitingPostInjectionProgressCheck === true;
  const hasProgressed =
    !first &&
    (incompleteCount < s.lastIncompleteCount! ||
      (s.lastCompletedCount !== undefined && completed > s.lastCompletedCount) ||
      (s.lastTodoSnapshot !== undefined && snapshot !== s.lastTodoSnapshot));
  s.lastIncompleteCount = incompleteCount;
  s.lastCompletedCount = completed;
  s.lastTodoSnapshot = snapshot;
  if (first || hasProgressed) {
    s.stagnationCount = 0;
    if (hasProgressed) {
      s.awaitingPostInjectionProgressCheck = false;
      s.continuationResponseObserved = false;
      s.continuationBlockReason = undefined;
      s.pendingUserMessageID = undefined;
    }
    return { hasProgressed };
  }
  if (!awaiting) return { hasProgressed: false };
  s.awaitingPostInjectionProgressCheck = false;
  if (s.continuationResponseObserved === true && s.continuationBlockReason !== "user-interruption") {
    s.continuationBlockReason = "directive-response";
  }
  s.continuationResponseObserved = false;
  s.pendingUserMessageID = undefined;
  s.stagnationCount += 1;
  return { hasProgressed: false };
}

export function resetContinuationProgress(s: SessionState): void {
  Object.assign(s, {
    lastIncompleteCount: undefined,
    stagnationCount: 0,
    awaitingPostInjectionProgressCheck: false,
    continuationResponseObserved: false,
    continuationBlockReason: undefined,
    pendingUserMessageID: undefined,
    allTodosCompletedAt: undefined,
    lastCompletedCount: undefined,
    lastTodoSnapshot: undefined,
  });
}
