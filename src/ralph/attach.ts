// ralph-loop 接線：experimental.idle hook 與事件訂閱轉發到狀態機。
// 索引：L5 RalphAttachee / L7 IdleInput / L8 Event / L10-L14 RalphAttachOptions / L16-L37 attachRalphLoop
import type { RalphLoop } from "./loop";

export type RalphAttachee = Pick<RalphLoop, "onIdle" | "onTextDelta" | "onInterrupted" | "onFailed" | "onDeleted">;

type IdleInput = { sessionID: string; background?: ReadonlyArray<{ sessionID?: string }> };
type Event = { type: string; data?: Record<string, unknown> };

export type RalphAttachOptions = {
  session: { hook(name: string, fn: (input: IdleInput) => unknown): Promise<{ dispose(): Promise<void> }> };
  event: { subscribe(options?: { signal?: AbortSignal }): AsyncIterable<Event> };
  loop: RalphAttachee;
};

export async function attachRalphLoop(o: RalphAttachOptions): Promise<{ dispose(): Promise<void> }> {
  const controller = new AbortController();
  const registration = await o.session.hook("experimental.idle", (input) =>
    o.loop.onIdle(input.sessionID, input.background?.some((item) => item.sessionID === input.sessionID)),
  );
  void (async () => {
    for await (const e of o.event.subscribe({ signal: controller.signal })) {
      const data = e.data ?? {};
      const sessionID = String(data.sessionID ?? "");
      if (e.type === "session.text.delta") o.loop.onTextDelta(sessionID, String(data.delta ?? ""));
      else if (e.type === "session.execution.interrupted") o.loop.onInterrupted(sessionID);
      else if (e.type === "session.execution.failed") await o.loop.onFailed(sessionID);
      else if (e.type === "session.deleted") o.loop.onDeleted(sessionID);
    }
  })();
  return {
    async dispose() {
      controller.abort();
      await registration.dispose();
    },
  };
}
