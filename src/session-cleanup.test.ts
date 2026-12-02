// 檔案：src/session-cleanup.ts 測試（R9：統一 session.deleted 清理）
//  L9-L14  attachSessionCleanup：收到 session.deleted 時對所有 target 呼叫 clear(sessionID)，缺 id 略過，cleanup 後停止
import { describe, expect, test } from "bun:test";
import { attachSessionCleanup } from "./session-cleanup";

type Event = { type: string; properties?: Record<string, unknown> };

function fakeEvent() {
  const queue: Event[] = [];
  let release: (() => void) | undefined;
  const subscribe = () =>
    (async function* () {
      for (;;) {
        const next = queue.shift();
        if (next) yield next;
        else await new Promise<void>((r) => (release = r));
      }
    })();
  const push = (e: Event) => {
    queue.push(e);
    release?.();
    release = undefined;
  };
  return { subscribe, push };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("attachSessionCleanup", () => {
  test("clears every target for session.deleted and skips events without an id", async () => {
    const { subscribe, push } = fakeEvent();
    const a: string[] = [];
    const b: string[] = [];
    const dispose = attachSessionCleanup({ subscribe }, [{ clear: (id) => a.push(id) }, { clear: (id) => b.push(id) }]);
    push({ type: "session.deleted", properties: {} });
    push({ type: "session.deleted", properties: { sessionID: "s1" } });
    push({ type: "session.deleted", properties: { info: { id: "s2" } } });
    push({ type: "session.idle", properties: { sessionID: "s3" } });
    await sleep(10);
    expect(a).toEqual(["s1", "s2"]);
    expect(b).toEqual(["s1", "s2"]);
    dispose();
    push({ type: "session.deleted", properties: { sessionID: "s4" } });
    await sleep(10);
    expect(a).toEqual(["s1", "s2"]);
  });
});
