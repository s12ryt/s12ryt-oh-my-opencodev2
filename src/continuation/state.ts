// state.ts — 續作狀態：每 session 一份、TTL 清理、stop 標記與 compaction guard
// 索引：L7 BlockReason / L9-L32 SessionState / L34-L46 createSessionState / L47-L74 createContinuationStates 與 ContinuationStates / L75-L96 compaction guard

import { COMPACTION_GUARD_MS, SESSION_STATE_PRUNE_INTERVAL_MS, SESSION_STATE_TTL_MS } from "./constants";
import { hasIncompleteTodos as isOpen, type Todo } from "./todo";

export type BlockReason = "user-interruption" | "directive-response";

export type SessionState = {
  lastAccessedAt: number;
  todos: Todo[];
  wasCancelled: boolean;
  abortDetectedAt?: number;
  tokenLimitDetected: boolean;
  unrecoverableErrorDetected: boolean;
  inFlight: boolean;
  lastInjectedAt?: number;
  consecutiveFailures: number;
  awaitingPostInjectionProgressCheck: boolean;
  continuationResponseObserved: boolean;
  continuationBlockReason?: BlockReason;
  pendingUserMessageID?: string;
  stagnationCount: number;
  lastIncompleteCount?: number;
  lastCompletedCount?: number;
  lastTodoSnapshot?: string;
  allTodosCompletedAt?: number;
  recentCompactionAt?: number;
  recentCompactionEpoch?: number;
  acknowledgedCompactionEpoch?: number;
  countdownStartedAt?: number;
};

export function createSessionState(now: number): SessionState {
  return {
    lastAccessedAt: now, todos: [], wasCancelled: false, abortDetectedAt: undefined,
    tokenLimitDetected: false, unrecoverableErrorDetected: false, inFlight: false,
    lastInjectedAt: undefined, consecutiveFailures: 0, awaitingPostInjectionProgressCheck: false,
    continuationResponseObserved: false, continuationBlockReason: undefined, pendingUserMessageID: undefined,
    stagnationCount: 0, lastIncompleteCount: undefined, lastCompletedCount: undefined, lastTodoSnapshot: undefined,
    allTodosCompletedAt: undefined, recentCompactionAt: undefined, recentCompactionEpoch: undefined,
    acknowledgedCompactionEpoch: undefined, countdownStartedAt: undefined,
  };
}

/** 每 session 一份狀態；每 2 分鐘清掉 10 分鐘未存取者（原版 sessionStateStore）。 */
export function createContinuationStates(now: () => number = Date.now) {
  const sessions = new Map<string, SessionState>();
  const stopped = new Set<string>();
  let lastPruneAt = Number.NEGATIVE_INFINITY;
  const prune = () => {
    if (now() - lastPruneAt < SESSION_STATE_PRUNE_INTERVAL_MS) return;
    lastPruneAt = now();
    for (const [id, s] of sessions) if (lastPruneAt - s.lastAccessedAt > SESSION_STATE_TTL_MS) sessions.delete(id);
  };
  const getExisting = (id: string) => sessions.get(id);
  const get = (id: string) => {
    const s = getExisting(id) ?? createSessionState(now());
    s.lastAccessedAt = now();
    sessions.set(id, s);
    prune();
    return s;
  };
  const remove = (id: string) => { sessions.delete(id); stopped.delete(id); };
  const stop = (id: string) => { stopped.add(id); };
  const start = (id: string) => { stopped.delete(id); };
  const isStopped = (id: string) => stopped.has(id);
  const hasOpen = (id: string) => { const s = getExisting(id); return !!s && isOpen(s.todos); };
  return { get, getExisting, remove, stop, start, isStopped, hasIncompleteTodos: hasOpen };
}

export type ContinuationStates = ReturnType<typeof createContinuationStates>;

/** session.compaction.ended 時重新計時，回傳新的 epoch。 */
export function armCompactionGuard(s: SessionState, now: number): number {
  s.recentCompactionAt = now;
  s.recentCompactionEpoch = (s.recentCompactionEpoch ?? 0) + 1;
  return s.recentCompactionEpoch;
}

/** epoch 相符才視為已確認（模型已在新 context 下回應）。 */
export function acknowledgeCompactionGuard(s: SessionState, epoch: number | undefined): boolean {
  if (epoch === undefined || epoch !== s.recentCompactionEpoch) return false;
  s.acknowledgedCompactionEpoch = epoch;
  return true;
}

/** 已 arm、未確認且仍在 60 秒內。 */
export function isCompactionGuardActive(s: SessionState, now: number): boolean {
  return (
    s.recentCompactionAt !== undefined &&
    s.recentCompactionEpoch !== undefined &&
    s.acknowledgedCompactionEpoch !== s.recentCompactionEpoch &&
    now - s.recentCompactionAt < COMPACTION_GUARD_MS
  );
}
