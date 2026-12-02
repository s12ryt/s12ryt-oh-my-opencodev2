// 檔案：src/session-cleanup.ts（R9：統一 session.deleted 清理）
//  L7  CleanupTarget：具備 clear(sessionID) 的清理目標
//  L9-L20 attachSessionCleanup：訂閱事件，session.deleted → 依序 clear 所有 target；回傳 abort cleanup
export type CleanupTarget = { clear(sessionID: string): void };

type CleanupEvent = { type: string; properties?: { sessionID?: string; info?: { id?: string } } };

export function attachSessionCleanup(
  event: { subscribe(options?: { signal?: AbortSignal }): AsyncIterable<CleanupEvent> },
  targets: CleanupTarget[],
): () => void {
  const controller = new AbortController();
  (async () => {
    for await (const e of event.subscribe({ signal: controller.signal })) {
      if (controller.signal.aborted || e.type !== "session.deleted") continue;
      const sessionID = e.properties?.sessionID ?? e.properties?.info?.id;
      if (!sessionID) continue;
      for (const t of targets) t.clear(sessionID);
    }
  })();
  return () => controller.abort();
}
