// todo-continuation：omo todo-continuation-enforcer 精簡版（session idle 且有未完成 todo → 自動續作）
// L10-L22 常數：前綴 / 續作提示 / 冷卻、停滯、失敗上限
// L24-L36 純函式：getIncompleteCount L24 / getTodoSnapshot L28 / buildContinuationPrompt L32
// L39-L48 型別 SessionState / Decision；L50 decide：是否續作（停止 / 全完成 / 無 todo / 背景 / 失敗上限 / 冷卻 / 停滯）
// L71  createContinuationState（型別 L110）：每 session 狀態與 start / stop / setTodos / recordInjected / recordFailure / clear（R9）
// L116-L148 attachTodoContinuation：experimental.idle → 先讀 options.todos 的自身儲存清單 → nudge（options.claim 防多實例重複）；todowrite / TodoWrite execute.after → 記錄 todos

export type Todo = { content: string; status: string; id?: string; priority?: string };

export const DIRECTIVE_PREFIX = "[SYSTEM DIRECTIVE: S12RYT-OH-MY-OPENCODEV2";
export const CONTINUATION_PROMPT = `${DIRECTIVE_PREFIX} - TODO CONTINUATION]
Incomplete tasks remain in your todo list. Continue working on the next pending task.

- Proceed without asking for permission
- Mark each task complete when finished
- Do not stop until all tasks are done
- If you believe all work is already complete, the system is questioning your completion claim. Critically re-examine each todo item from a skeptical perspective, verify the work was actually done correctly, and update the todo list accordingly.`;
export const COOLDOWN_MS = 5_000;
export const MAX_STAGNATION_COUNT = 3;
export const MAX_CONSECUTIVE_FAILURES = 5;
export const FAILURE_RESET_WINDOW_MS = 5 * 60_000;
const DONE = new Set(["completed", "cancelled", "blocked", "deleted"]);

export function getIncompleteCount(todos: Todo[]): number {
  return todos.filter((t) => !DONE.has(t.status)).length;
}

export function getTodoSnapshot(todos: Todo[]): string {
  return todos.map((t) => `${t.id ?? t.content}=${t.status}`).sort().join("|");
}

export function buildContinuationPrompt(todos: Todo[]): string {
  const remaining = todos.filter((t) => t.status !== "completed" && t.status !== "cancelled");
  const list = remaining.map((t) => `- [${t.status}] ${t.content}`).join("\n");
  const done = todos.length - getIncompleteCount(todos);
  return `${CONTINUATION_PROMPT}\n\n[Status: ${done}/${todos.length} completed, ${getIncompleteCount(todos)} remaining]\n\nRemaining tasks:\n${list}`;
}

export type SessionState = {
  active: boolean;
  allDone: boolean;
  todos: Todo[];
  lastInjectedAt: number;
  lastSnapshot: string;
  stagnationCount: number;
  consecutiveFailures: number;
};
export type Decision = { action: "continue" | "skip" | "stop"; reason: string };

export function decide(s: SessionState, now: number, backgroundCount: number): Decision {
  if (!s.active) return { action: "skip", reason: "stopped" };
  if (s.allDone) return { action: "skip", reason: "all complete" };
  if (s.todos.length === 0) return { action: "skip", reason: "no todos" };
  if (getIncompleteCount(s.todos) === 0) {
    s.allDone = true;
    return { action: "skip", reason: "all complete" };
  }
  if (backgroundCount > 0) return { action: "skip", reason: "background" };
  if (s.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
    if (now - s.lastInjectedAt >= FAILURE_RESET_WINDOW_MS) s.consecutiveFailures = 0;
    else return { action: "stop", reason: "failures" };
  }
  const cooldown = COOLDOWN_MS * 2 ** Math.min(s.consecutiveFailures, 5);
  if (s.lastInjectedAt > 0 && now - s.lastInjectedAt < cooldown) return { action: "skip", reason: "cooldown" };
  const snapshot = getTodoSnapshot(s.todos);
  s.stagnationCount = s.lastInjectedAt > 0 && snapshot === s.lastSnapshot ? s.stagnationCount + 1 : 0;
  if (s.stagnationCount >= MAX_STAGNATION_COUNT) return { action: "stop", reason: "stagnation" };
  return { action: "continue", reason: "incomplete todos" };
}

export function createContinuationState() {
  const sessions = new Map<string, SessionState>();
  const get = (sessionID: string): SessionState => {
    let s = sessions.get(sessionID);
    if (!s) {
      s = { active: true, allDone: false, todos: [], lastInjectedAt: 0, lastSnapshot: "", stagnationCount: 0, consecutiveFailures: 0 };
      sessions.set(sessionID, s);
    }
    return s;
  };
  return {
    get,
    clear: (sessionID: string) => sessions.delete(sessionID),
    isStopped: (sessionID: string) => !get(sessionID).active,
    start: (sessionID: string) => {
      const s = get(sessionID);
      s.active = true;
      s.allDone = false;
      s.stagnationCount = 0;
      s.consecutiveFailures = 0;
    },
    stop: (sessionID: string) => {
      get(sessionID).active = false;
    },
    setTodos: (sessionID: string, todos: Todo[]) => {
      const s = get(sessionID);
      s.todos = todos;
      if (getIncompleteCount(todos) > 0) s.allDone = false;
    },
    recordInjected: (sessionID: string) => {
      const s = get(sessionID);
      s.consecutiveFailures = 0;
      s.lastSnapshot = getTodoSnapshot(s.todos);
    },
    recordFailure: (sessionID: string) => {
      get(sessionID).consecutiveFailures += 1;
    },
  };
}
export type ContinuationState = ReturnType<typeof createContinuationState>;

type HookTarget = { hook(name: string, fn: (e: any) => unknown): Promise<{ dispose(): void }> };
type IdleEvent = { sessionID: string; background?: unknown[] };
type AfterEvent = { tool: string; status: string; sessionID: string; input?: { todos?: Todo[] } };

export async function attachTodoContinuation(
  session: HookTarget,
  tool: HookTarget,
  state: ContinuationState,
  nudge: (sessionID: string, text: string) => Promise<unknown>,
  options: {
    now?: () => number;
    claim?: (sessionID: string, ttlMs: number) => boolean;
    todos?: (sessionID: string) => Todo[] | undefined;
  } = {},
) {
  const now = options.now ?? (() => Date.now());
  const idle = await session.hook("experimental.idle", async (e: IdleEvent) => {
    const s = state.get(e.sessionID);
    const stored = options.todos?.(e.sessionID);
    if (stored) state.setTodos(e.sessionID, stored);
    if (decide(s, now(), e.background?.length ?? 0).action !== "continue") return;
    s.lastInjectedAt = now();
    try {
      await nudge(e.sessionID, buildContinuationPrompt(s.todos));
      state.recordInjected(e.sessionID);
    } catch {
      state.recordFailure(e.sessionID);
    }
  });
  const after = await tool.hook("execute.after", (e: AfterEvent) => {
    if ((e.tool === "todowrite" || e.tool === "TodoWrite") && e.status === "completed" && Array.isArray(e.input?.todos)) state.setTodos(e.sessionID, e.input.todos as Todo[]);
  });
  return () => {
    idle.dispose();
    after.dispose();
  };
}
