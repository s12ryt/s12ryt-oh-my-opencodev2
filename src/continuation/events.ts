// events.ts — session 事件對狀態的影響（原版 handler 與 non-idle 事件的 V2 對應）
// 索引：L9-L15 onAssistantActivity / L16-L29 onInterrupted / L30-L34 onSessionFailed / L35-L45 recordInjected / L46-L51 recordInjectionFailure / L53-L56 flagError

import { isTokenLimitError, isUnrecoverableRequestError, toSessionError } from "./detect";
import { markContinuationResponseObserved } from "./lifecycle";
import type { SessionState } from "./state";

/** 模型有任何輸出：記為已回應，並清掉中斷旗標。 */
export function onAssistantActivity(s: SessionState): void {
  markContinuationResponseObserved(s);
  s.abortDetectedAt = undefined;
  s.wasCancelled = false;
}

/** 原版 abort（MessageAbortedError / AbortError）：使用者取消，進度紀錄整個重來。 */
export function onInterrupted(s: SessionState, now: number): void {
  s.wasCancelled = true;
  s.abortDetectedAt = now;
  s.lastIncompleteCount = undefined;
  s.lastInjectedAt = undefined;
  s.awaitingPostInjectionProgressCheck = false;
  s.continuationResponseObserved = false;
  s.continuationBlockReason = undefined;
  s.pendingUserMessageID = undefined;
  s.stagnationCount = 0;
  s.consecutiveFailures = 0;
}

/** 原版 session.error：token 上限或 400 / 422 之後不再續作。 */
export function onSessionFailed(s: SessionState, error: unknown): void {
  flagError(s, toSessionError(error));
}

/** 注入成功：等待這次續作的進度檢查。 */
export function recordInjected(s: SessionState, now: number): void {
  s.inFlight = false;
  s.lastInjectedAt = now;
  s.awaitingPostInjectionProgressCheck = true;
  s.continuationResponseObserved = false;
  s.continuationBlockReason = undefined;
  s.pendingUserMessageID = undefined;
  s.consecutiveFailures = 0;
}

/** 注入失敗：計一次失敗；token 上限或不可恢復錯誤同樣立旗標。 */
export function recordInjectionFailure(s: SessionState, error: unknown, now: number): void {
  s.inFlight = false;
  s.lastInjectedAt = now;
  s.consecutiveFailures += 1;
  flagError(s, toSessionError(error));
}

function flagError(s: SessionState, error: ReturnType<typeof toSessionError>): void {
  if (isTokenLimitError(error)) s.tokenLimitDetected = true;
  else if (isUnrecoverableRequestError(error)) s.unrecoverableErrorDetected = true;
}
