// ralph-loop 狀態機（對齊 oh-my-opencode 4.0.0：idle 續作、完成偵測、迭代上限、錯誤重試、手動中斷）。
// 索引：L7 RalphToast / L9-L15 RalphLoopOptions / L17-L26 RalphLoop / L28-L130 createRalphLoop（內含三種 toast、buildContinuationPrompt、continueIteration、advance）
import { RALPH_CONTINUATION_PROMPT } from "../commands/templates";
import { createPromiseDetector } from "./detect";
import { DEFAULT_COMPLETION_PROMISE, DEFAULT_MAX_ITERATIONS, clearRalphState, readRalphState, writeRalphState, type RalphState } from "./state";

export type RalphToast = { title: string; message: string; variant: "info" | "success" | "warning" | "error"; duration: number };

export type RalphLoopOptions = {
  file: string;
  inject: (sessionID: string, text: string) => Promise<unknown>;
  createSession?: (parentID: string, title: string) => Promise<string | null>;
  toast: (toast: RalphToast) => void;
  now?: () => number;
};

export type RalphLoop = {
  startLoop: (sessionID: string, prompt: string, options?: { maxIterations?: number; completionPromise?: string; strategy?: "reset" | "continue" }) => boolean;
  cancelLoop: (sessionID: string) => boolean;
  getState: () => RalphState | null;
  onTextDelta: (sessionID: string, delta: string) => void;
  onIdle: (sessionID: string, background?: boolean) => Promise<void>;
  onInterrupted: (sessionID: string) => void;
  onFailed: (sessionID: string) => Promise<void>;
  onDeleted: (sessionID: string) => void;
};

export function createRalphLoop(o: RalphLoopOptions): RalphLoop {
  const detector = createPromiseDetector();
  const retried = new Map<string, number>();
  const now = o.now ?? Date.now;
  let tracked: { sessionID: string; promise: string } | undefined;

  const owns = (state: RalphState, sessionID: string) => state.session_id === undefined || state.session_id === sessionID;

  async function continueIteration(state: RalphState, previousSessionID: string) {
    const prompt = RALPH_CONTINUATION_PROMPT.replace("{{ITERATION}}", String(state.iteration))
      .replace("{{MAX}}", String(state.max_iterations))
      .replace("{{PROMISE}}", state.completion_promise)
      .replace("{{PROMPT}}", state.prompt);
    if (state.strategy === "reset" && o.createSession) {
      const sessionID = await o.createSession(previousSessionID, "Ralph Loop Iteration").catch(() => null);
      if (!sessionID) return;
      await o.inject(sessionID, prompt);
      if (writeRalphState(o.file, { ...state, session_id: sessionID })) tracked = { sessionID, promise: state.completion_promise };
      return;
    }
    await o.inject(previousSessionID, prompt);
  }

  async function advance(state: RalphState, sessionID: string) {
    const next = { ...state, iteration: state.iteration + 1 };
    if (!writeRalphState(o.file, next)) return;
    o.toast({ title: "Ralph Loop", message: `Iteration ${next.iteration}/${next.max_iterations}`, variant: "info", duration: 2000 });
    await continueIteration(next, sessionID).catch(() => {});
    return next;
  }

  function stop(state: RalphState, toast: RalphToast) {
    clearRalphState(o.file);
    o.toast(toast);
  }

  const capReached = (state: RalphState) =>
    stop(state, {
      title: "Ralph Loop Stopped",
      message: `Max iterations (${state.max_iterations}) reached without completion`,
      variant: "warning",
      duration: 5000,
    });

  return {
    startLoop(sessionID, prompt, options) {
      const completionPromise = options?.completionPromise ?? DEFAULT_COMPLETION_PROMISE;
      const state: RalphState = {
        active: true,
        iteration: 1,
        max_iterations: options?.maxIterations ?? DEFAULT_MAX_ITERATIONS,
        completion_promise: completionPromise,
        initial_completion_promise: completionPromise,
        started_at: new Date(now()).toISOString(),
        prompt,
        session_id: sessionID,
        strategy: options?.strategy ?? "continue",
      };
      if (!writeRalphState(o.file, state)) return false;
      detector.reset(sessionID);
      tracked = { sessionID, promise: completionPromise };
      return true;
    },
    cancelLoop(sessionID) {
      const state = readRalphState(o.file);
      if (!state || state.session_id !== sessionID) return false;
      return clearRalphState(o.file);
    },
    getState: () => readRalphState(o.file),
    onTextDelta(sessionID, delta) {
      if (tracked?.sessionID === sessionID) detector.push(sessionID, delta, tracked.promise);
    },
    async onIdle(sessionID, background = false) {
      const state = readRalphState(o.file);
      if (!state?.active || background || !owns(state, sessionID)) return;
      if (detector.seen(sessionID)) {
        stop(state, { title: "Ralph Loop Complete!", message: `Task completed after ${state.iteration} iteration(s)`, variant: "success", duration: 5000 });
        return;
      }
      if (retried.get(sessionID) === state.iteration) {
        retried.delete(sessionID);
        return;
      }
      if (state.iteration >= state.max_iterations) return void capReached(state);
      await advance(state, sessionID);
    },
    onInterrupted(sessionID) {
      const state = readRalphState(o.file);
      if (state?.session_id === sessionID) clearRalphState(o.file);
    },
    async onFailed(sessionID) {
      const state = readRalphState(o.file);
      if (!state?.active || !owns(state, sessionID)) return;
      if (state.iteration >= state.max_iterations) return void capReached(state);
      const next = await advance(state, sessionID);
      if (next) retried.set(sessionID, next.iteration);
    },
    onDeleted(sessionID) {
      const state = readRalphState(o.file);
      if (state?.session_id === sessionID) clearRalphState(o.file);
    },
  };
}
