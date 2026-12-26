// countdown.ts — 續作倒數（可取消的 2 秒等待）
// 索引：L6-L8 Sleep / L9-L23 defaultSleep / L24-L45 createCountdown / L46-L57 runCountdown

import { COUNTDOWN_SECONDS } from "./constants";

export type Sleep = (ms: number, signal: AbortSignal) => Promise<void>;

/** setTimeout 等待；abort 時立即結束。 */
export const defaultSleep: Sleep = (ms, signal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });

/** 每 session 一個可取消的倒數；同一 session 重開會先取消舊的。 */
export function createCountdown() {
  const active = new Map<string, AbortController>();
  const cancel = (id: string) => {
    active.get(id)?.abort();
    active.delete(id);
  };
  return {
    start(id: string): AbortSignal {
      cancel(id);
      const controller = new AbortController();
      active.set(id, controller);
      return controller.signal;
    },
    cancel,
    cancelAll() {
      for (const id of [...active.keys()]) cancel(id);
    },
    active: (id: string) => active.has(id),
  };
}

/** 等滿 ms 毫秒；期間被取消回傳 false。 */
export async function runCountdown(
  id: string,
  countdown: ReturnType<typeof createCountdown>,
  sleep: Sleep,
  ms: number = COUNTDOWN_SECONDS * 1000,
): Promise<boolean> {
  const signal = countdown.start(id);
  await sleep(ms, signal);
  const completed = !signal.aborted;
  countdown.cancel(id);
  return completed;
}
