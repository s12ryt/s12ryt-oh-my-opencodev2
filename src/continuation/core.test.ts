// todo 自動續作：todo / prompt / detect / progress 的單元測試（對齊 omo 5.1.30 todo-continuation-enforcer）
// 索引：L16-L22 共用 fixture / L24-L38 todo helpers / L39-L56 continuation prompt / L57-L75 error detectors / L76-L163 continuation progress
import { describe, expect, test } from "bun:test";
import { getIncompleteCount, getTodoSnapshot, hasIncompleteTodos, type Todo } from "./todo";
import {
  buildContinuationPrompt,
  CONTINUATION_PROMPT,
  INTERNAL_INITIATOR_MARKER,
  isInternalSystemDirective,
  withInternalMarker,
} from "./prompt";
import { isTokenLimitError, isUnrecoverableRequestError } from "./detect";
import { resetContinuationProgress, trackContinuationProgress } from "./progress";
import { createSessionState } from "./state";

const todos: Todo[] = [
  { content: "a", status: "completed" },
  { content: "b", status: "cancelled" },
  { content: "c", status: "blocked" },
  { content: "d", status: "pending" },
  { content: "e", status: "in_progress", id: "t5", priority: "high" },
];

describe("todo helpers", () => {
  test("counts incomplete todos with the original done statuses", () => {
    expect(getIncompleteCount(todos)).toBe(2);
    expect(hasIncompleteTodos(todos)).toBe(true);
    expect(hasIncompleteTodos([{ content: "a", status: "completed" }, { content: "b", status: "cancelled" }])).toBe(false);
  });

  test("snapshots todos by id or content:priority regardless of order", () => {
    const low = { content: "x", status: "pending", priority: "low" };
    const high = { content: "x", status: "pending", priority: "high" };
    expect(getTodoSnapshot([low, high])).toBe("x:high=pending|x:low=pending");
    expect(getTodoSnapshot([{ ...todos[4] }, todos[3]])).toBe("d:undefined=pending|t5=in_progress");
  });
});

describe("continuation prompt", () => {
  test("is the original verbatim and lists remaining tasks", () => {
    expect(CONTINUATION_PROMPT.startsWith("[SYSTEM DIRECTIVE: OH-MY-OPENCODE - TODO CONTINUATION]\n\nIncomplete tasks remain")).toBe(true);
    expect(CONTINUATION_PROMPT.endsWith("verify the work was actually done correctly, and update the todo list accordingly.")).toBe(true);
    expect(buildContinuationPrompt(todos)).toBe(
      `${CONTINUATION_PROMPT}\n\n[Status: 2/5 completed, 3 remaining]\n\nRemaining tasks:\n- [blocked] c\n- [pending] d\n- [in_progress] e`,
    );
  });

  test("marks injected text with the internal initiator marker", () => {
    expect(INTERNAL_INITIATOR_MARKER).toBe("<!-- OMO_INTERNAL_INITIATOR -->");
    expect(withInternalMarker("go")).toBe("go\n<!-- OMO_INTERNAL_INITIATOR -->");
    expect(isInternalSystemDirective("[SYSTEM DIRECTIVE: OH-MY-OPENCODE - TODO CONTINUATION]\n…")).toBe(true);
    expect(isInternalSystemDirective("  ultrawork [SYSTEM DIRECTIVE: OH-MY-OPENCODE - RALPH LOOP 2/10]\n…")).toBe(true);
    expect(isInternalSystemDirective("please continue")).toBe(false);
  });
});

describe("error detectors", () => {
  test("flags token limit errors by type or message unless retryable", () => {
    expect(isTokenLimitError({ type: "ContextOverflowError", message: "x" })).toBe(false);
    expect(isTokenLimitError({ type: "context_length_exceeded", message: "x" })).toBe(true);
    expect(isTokenLimitError({ type: "ContextLengthError", message: "x" })).toBe(true);
    expect(isTokenLimitError({ type: "generic", message: "Prompt is too long" })).toBe(true);
    expect(isTokenLimitError({ type: "generic", message: "rate limit", retryAfterMs: 1000 })).toBe(false);
    expect(isTokenLimitError({ type: "context_length_exceeded", message: "x", retryAfterMs: 5 })).toBe(false);
  });

  test("flags unrecoverable 400 / 422 request errors", () => {
    expect(isUnrecoverableRequestError({ type: "InvalidRequestError", message: "bad", status: 400 })).toBe(true);
    expect(isUnrecoverableRequestError({ type: "InvalidRequestError", message: "bad", status: 422 })).toBe(true);
    expect(isUnrecoverableRequestError({ type: "ServerError", message: "boom", status: 500 })).toBe(false);
    expect(isUnrecoverableRequestError({ type: "InvalidRequestError", message: "bad", status: 400, retryAfterMs: 5 })).toBe(false);
    expect(isUnrecoverableRequestError({ type: "NotFoundError", message: "nope", status: 404 })).toBe(false);
  });
});

describe("continuation progress", () => {
  test("does not count the first tracking as stagnation", () => {
    const s = createSessionState(1000);
    expect(trackContinuationProgress(s, 2, todos).hasProgressed).toBe(false);
    expect(s.stagnationCount).toBe(0);
    expect(s.lastIncompleteCount).toBe(2);
  });

  test("resets stagnation and pending flags when progress is made", () => {
    const s = createSessionState(1000);
    trackContinuationProgress(s, 2, todos);
    Object.assign(s, { stagnationCount: 2, awaitingPostInjectionProgressCheck: true, continuationResponseObserved: true, pendingUserMessageID: "m1" });
    expect(trackContinuationProgress(s, 1, todos).hasProgressed).toBe(true);
    expect(s.stagnationCount).toBe(0);
    expect(s.awaitingPostInjectionProgressCheck).toBe(false);
    expect(s.continuationResponseObserved).toBe(false);
    expect(s.pendingUserMessageID).toBeUndefined();
  });

  test("counts stagnation whenever an awaited injection made no progress", () => {
    const answered = createSessionState(1000);
    trackContinuationProgress(answered, 2, todos);
    Object.assign(answered, { awaitingPostInjectionProgressCheck: true, continuationResponseObserved: true });
    expect(trackContinuationProgress(answered, 2, todos).hasProgressed).toBe(false);
    expect(answered.stagnationCount).toBe(1);
    expect(answered.awaitingPostInjectionProgressCheck).toBe(false);
    expect(answered.continuationResponseObserved).toBe(false);
    expect(answered.continuationBlockReason).toBe("directive-response");

    const silent = createSessionState(1000);
    trackContinuationProgress(silent, 2, todos);
    Object.assign(silent, { awaitingPostInjectionProgressCheck: true, continuationResponseObserved: false });
    trackContinuationProgress(silent, 2, todos);
    expect(silent.stagnationCount).toBe(1);
    expect(silent.continuationBlockReason).toBeUndefined();
  });

  test("keeps a pending user interruption as the block reason while counting stagnation", () => {
    const s = createSessionState(1000);
    trackContinuationProgress(s, 2, todos);
    Object.assign(s, { awaitingPostInjectionProgressCheck: true, continuationResponseObserved: true, continuationBlockReason: "user-interruption" as const });
    trackContinuationProgress(s, 2, todos);
    expect(s.stagnationCount).toBe(1);
    expect(s.continuationBlockReason).toBe("user-interruption");
  });

  test("detects progress from fewer incomplete todos or a changed snapshot", () => {
    const s = createSessionState(1000);
    trackContinuationProgress(s, 2, todos);
    const next = todos.map((t) => (t.content === "c" ? { content: "c2", status: "completed" } : t));
    expect(trackContinuationProgress(s, 1, next).hasProgressed).toBe(true);

    const renamed = createSessionState(1000);
    trackContinuationProgress(renamed, 2, todos);
    const d2 = todos.map((t) => (t.content === "d" ? { ...t, content: "d2" } : t));
    expect(trackContinuationProgress(renamed, 2, d2).hasProgressed).toBe(true);
  });

  test("does not count stagnation when no injection is awaited", () => {
    const s = createSessionState(1000);
    trackContinuationProgress(s, 2, todos);
    trackContinuationProgress(s, 2, todos);
    expect(s.stagnationCount).toBe(0);
  });

  test("reset clears every tracked progress field including the completion timestamp", () => {
    const s = createSessionState(1000);
    trackContinuationProgress(s, 2, todos);
    Object.assign(s, {
      stagnationCount: 3,
      awaitingPostInjectionProgressCheck: true,
      continuationResponseObserved: true,
      continuationBlockReason: "directive-response" as const,
      pendingUserMessageID: "m1",
      allTodosCompletedAt: 5000,
    });
    resetContinuationProgress(s);
    expect(s.lastIncompleteCount).toBeUndefined();
    expect(s.stagnationCount).toBe(0);
    expect(s.awaitingPostInjectionProgressCheck).toBe(false);
    expect(s.continuationResponseObserved).toBe(false);
    expect(s.continuationBlockReason).toBeUndefined();
    expect(s.pendingUserMessageID).toBeUndefined();
    expect(s.allTodosCompletedAt).toBeUndefined();
    expect(s.lastCompletedCount).toBeUndefined();
    expect(s.lastTodoSnapshot).toBeUndefined();
  });
});
