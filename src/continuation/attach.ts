// attach.ts — 續作接線：experimental.idle hook、session 事件與工具 hook（原版 handler 的 V2 對應）
// 索引：L13 HookTarget / L14-L17 Toasts / L18-L21 ContinuationEvent / L23-L35 AttachOptions / L36-L57 injectContinuation / L59-L179 attachTodoContinuation（idle hook、工具 hook、session 事件、dispose）

import { QUESTION_TOOL_NAMES } from "./constants";
import { createCountdown, defaultSleep, runCountdown, type Sleep } from "./countdown";
import { onAssistantActivity, onInterrupted, onSessionFailed, recordInjected, recordInjectionFailure } from "./events";
import { evaluateIdle } from "./idle";
import { onUserMessage } from "./lifecycle";
import { buildContinuationPrompt, isInternalInjection } from "./prompt";
import { acknowledgeCompactionGuard, armCompactionGuard, isCompactionGuardActive, type ContinuationStates } from "./state";
import { getIncompleteCount, type Todo } from "./todo";

type HookTarget = { hook(name: string, fn: (input: any) => any): Promise<{ dispose(): Promise<void> }> };
type Toasts = {
  countdown(sessionID: string, startedAt: number, incompleteCount: number): void;
  cancel?(sessionID: string): void;
};
export type ContinuationEvent = {
  type: string;
  data?: { sessionID?: string; error?: unknown; item?: { type?: string; payload?: { text?: string; metadata?: unknown } } };
};

export type AttachOptions = {
  session: HookTarget;
  tool: HookTarget;
  event: { subscribe(options?: unknown): AsyncIterable<ContinuationEvent> };
  states: ContinuationStates;
  loadTodos(sessionID: string): Promise<Todo[] | undefined>;
  inject(sessionID: string, text: string): Promise<void>;
  toasts?: Toasts;
  now?: () => number;
  sleep?: Sleep;
};

/** 倒數結束後的最終檢查，通過才注入續作提示。 */
async function injectContinuation(o: AttachOptions, sessionID: string, now: () => number): Promise<void> {
  const s = o.states.get(sessionID);
  const todos = await o.loadTodos(sessionID);
  if (
    s.wasCancelled ||
    o.states.isStopped(sessionID) ||
    !todos ||
    getIncompleteCount(todos) === 0 ||
    isCompactionGuardActive(s, now()) ||
    s.continuationBlockReason !== undefined
  ) {
    s.inFlight = false;
    return;
  }
  s.inFlight = true;
  try {
    await o.inject(sessionID, buildContinuationPrompt(todos));
    recordInjected(s, now());
  } catch (error) {
    recordInjectionFailure(s, error, now());
  }
}

export async function attachTodoContinuation(o: AttachOptions): Promise<{ dispose(): Promise<void> }> {
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? defaultSleep;
  const countdown = createCountdown();
  const pendingQuestions = new Set<string>();
  const controller = new AbortController();

  const cancelCountdown = (sessionID: string) => {
    if (countdown.active(sessionID)) o.toasts?.cancel?.(sessionID);
    countdown.cancel(sessionID);
    const s = o.states.getExisting(sessionID);
    if (s) {
      s.countdownStartedAt = undefined;
      s.inFlight = false;
    }
  };
  const onActivity = (sessionID: string) => {
    const s = o.states.getExisting(sessionID);
    if (s) onAssistantActivity(s);
    cancelCountdown(sessionID);
  };

  const subscriptions = (async () => {
    for await (const e of o.event.subscribe({ signal: controller.signal })) {
      const d = e.data ?? {};
      const id = d.sessionID;
      const s = id ? o.states.get(id) : undefined;
      switch (e.type) {
        case "session.deleted":
          if (id) {
            o.states.remove(id);
            pendingQuestions.delete(id);
            countdown.cancel(id);
          }
          break;
        case "session.inbox.enqueued": {
          const item = d.item;
          if (id && (item?.type === "user" || item?.type === "synthetic") && isInternalInjection(item.payload)) {
            if (countdown.active(id)) cancelCountdown(id);
          } else if (id && item?.type === "user") {
            pendingQuestions.delete(id);
            if (onUserMessage(o.states.get(id), now()) !== "grace") cancelCountdown(id);
          }
          break;
        }
        case "session.execution.interrupted":
          if (s) onInterrupted(s, now());
          if (id) cancelCountdown(id);
          break;
        case "session.execution.failed":
        case "session.step.failed":
          if (s) onSessionFailed(s, d.error);
          if (id) cancelCountdown(id);
          break;
        case "session.compaction.ended":
          if (s) armCompactionGuard(s, now());
          break;
        case "session.execution.succeeded":
          if (s) {
            onAssistantActivity(s);
            acknowledgeCompactionGuard(s, s.recentCompactionEpoch);
          }
          if (id) cancelCountdown(id);
          break;
        case "session.execution.started":
          if (id) pendingQuestions.delete(id);
          if (id) onActivity(id);
          break;
        case "session.step.started":
        case "session.reasoning.started":
        case "session.text.started":
        case "session.tool.called":
          if (id) onActivity(id);
          break;
      }
    }
  })();
  subscriptions.catch(() => {});

  const idleReg = await o.session.hook("experimental.idle", async (input: { sessionID: string; background?: { sessionID: string }[] }) => {
    const { sessionID } = input;
    if (input.background?.some((b) => b.sessionID === sessionID)) return;
    const s = o.states.get(sessionID);
    const todos = await o.loadTodos(sessionID);
    const decision = evaluateIdle(s, { now: now(), stopped: o.states.isStopped(sessionID), unansweredQuestion: pendingQuestions.has(sessionID), todos });
    if (decision !== "countdown" || !todos) return;
    const startedAt = now();
    s.countdownStartedAt = startedAt;
    s.inFlight = true;
    o.toasts?.countdown(sessionID, startedAt, getIncompleteCount(todos));
    if (!(await runCountdown(sessionID, countdown, sleep))) return;
    s.countdownStartedAt = undefined;
    await injectContinuation(o, sessionID, now);
  });

  const beforeReg = await o.tool.hook("execute.before", (input: { tool?: string; sessionID?: string }) => {
    if (!input.sessionID) return;
    onActivity(input.sessionID);
    if (QUESTION_TOOL_NAMES.has(String(input.tool ?? "").toLowerCase())) pendingQuestions.add(input.sessionID);
  });

  const afterReg = await o.tool.hook("execute.after", (input: { tool?: string; sessionID?: string; status?: string; input?: { todos?: unknown } }) => {
    if (!input.sessionID) return;
    onActivity(input.sessionID);
    const name = String(input.tool ?? "").toLowerCase();
    if (QUESTION_TOOL_NAMES.has(name)) {
      if (input.status === "completed") pendingQuestions.delete(input.sessionID);
      return;
    }
    const todos = input.input?.todos;
    if (name === "todowrite" && input.status === "completed" && Array.isArray(todos)) o.states.get(input.sessionID).todos = todos as Todo[];
  });

  return {
    async dispose() {
      controller.abort();
      countdown.cancelAll();
      await Promise.all([idleReg, beforeReg, afterReg].map((reg) => reg.dispose()));
    },
  };
}
