// idle.ts — session 閒置時要不要續作（原版 handleSessionIdle 的判定順序）
// 索引：L15-L17 IdleDecision / L18-L54 evaluateIdle

import {
  ABORT_WINDOW_MS,
  CONTINUATION_COOLDOWN_MS,
  FAILURE_RESET_WINDOW_MS,
  MAX_CONSECUTIVE_FAILURES,
  MAX_STAGNATION_COUNT,
} from "./constants";
import { resetContinuationProgress, trackContinuationProgress } from "./progress";
import { isCompactionGuardActive, type SessionState } from "./state";
import { getIncompleteCount, type Todo } from "./todo";

export type IdleDecision = "skip" | "stop" | "countdown";

/** skip：這次不續作；stop：本 session 停止續作；countdown：開始 2 秒倒數。todos 省略代表讀取失敗。 */
export function evaluateIdle(
  s: SessionState,
  o: { now: number; stopped: boolean; unansweredQuestion: boolean; todos?: Todo[] },
): IdleDecision {
  const { now } = o;
  if (s.allTodosCompletedAt !== undefined) return "skip";
  if (s.wasCancelled) return "skip";
  if (s.tokenLimitDetected || s.unrecoverableErrorDetected) return "skip";
  const abortedRecently = s.abortDetectedAt !== undefined && now - s.abortDetectedAt < ABORT_WINDOW_MS;
  s.abortDetectedAt = undefined;
  if (abortedRecently) return "skip";
  if (o.unansweredQuestion) return "skip";
  if (!o.todos) return "skip";
  if (o.todos.length === 0) {
    resetContinuationProgress(s);
    return "stop";
  }
  const incomplete = getIncompleteCount(o.todos);
  if (incomplete === 0) {
    s.allTodosCompletedAt = now;
    resetContinuationProgress(s);
    return "stop";
  }
  if (s.inFlight) return "skip";
  if (s.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
    if (s.lastInjectedAt === undefined || now - s.lastInjectedAt >= FAILURE_RESET_WINDOW_MS) s.consecutiveFailures = 0;
    else return "skip";
  }
  const cooldown = CONTINUATION_COOLDOWN_MS * 2 ** Math.min(s.consecutiveFailures, 5);
  if (s.lastInjectedAt !== undefined && now - s.lastInjectedAt < cooldown) return "skip";
  if (isCompactionGuardActive(s, now)) return "skip";
  if (o.stopped) return "skip";
  trackContinuationProgress(s, incomplete, o.todos);
  if (s.continuationBlockReason !== undefined) return "skip";
  if (s.stagnationCount >= MAX_STAGNATION_COUNT) return "stop";
  return "countdown";
}
