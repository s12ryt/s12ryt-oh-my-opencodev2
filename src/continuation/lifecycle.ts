// lifecycle.ts — 續作生命週期（原版 hasAcceptedContinuationLifecycle 與使用者訊息分類）
// 索引：L8-L14 hasAcceptedContinuationLifecycle / L15-L19 markContinuationResponseObserved / L20-L27 clearInterruptionFlags / L28-L35 pauseForGenuineUserInterruption / L36-L44 onUserMessage

import { COUNTDOWN_GRACE_PERIOD_MS } from "./constants";
import type { SessionState } from "./state";

/** 續作已注入、模型已回應，或模型回應了指令卻沒進度。 */
export function hasAcceptedContinuationLifecycle(s: SessionState): boolean {
  return (
    s.awaitingPostInjectionProgressCheck || s.continuationResponseObserved || s.continuationBlockReason === "directive-response"
  );
}

/** 原版 markContinuationResponseObserved：只有等待進度檢查時才記為已回應。 */
export function markContinuationResponseObserved(s: SessionState): void {
  if (s.awaitingPostInjectionProgressCheck) s.continuationResponseObserved = true;
}

/** 清掉中斷、取消、token 上限與不可恢復錯誤旗標。 */
export function clearInterruptionFlags(s: SessionState): void {
  s.abortDetectedAt = undefined;
  s.wasCancelled = false;
  s.tokenLimitDetected = false;
  s.unrecoverableErrorDetected = false;
}

/** 原版 pauseForGenuineUserInterruption：使用者接管，續作暫停。 */
export function pauseForGenuineUserInterruption(s: SessionState): void {
  s.continuationBlockReason = "user-interruption";
  s.continuationResponseObserved = false;
  s.pendingUserMessageID = undefined;
  clearInterruptionFlags(s);
}

/** 原版使用者訊息分類：暫停、倒數 500ms 內的寬限，或清旗標續續追蹤。 */
export function onUserMessage(s: SessionState, now: number): "pause" | "grace" | "clear" {
  if (hasAcceptedContinuationLifecycle(s)) {
    pauseForGenuineUserInterruption(s);
    return "pause";
  }
  if (s.countdownStartedAt !== undefined && now - s.countdownStartedAt < COUNTDOWN_GRACE_PERIOD_MS) return "grace";
  clearInterruptionFlags(s);
  return "clear";
}
