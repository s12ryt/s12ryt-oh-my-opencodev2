// 檔案：src/session-cleanup.ts（R9：統一 session.deleted 清理）
//  L4  CleanupTarget：具備 clear(sessionID) 的清理目標
//  L8-L23 attachSessionCleanup：訂閱事件（payload 在 data，相容 properties），session.deleted → 依序 clear 所有 target；回傳 abort cleanup
export type CleanupTarget = { clear(sessionID: string): void };

type CleanupEvent = { type: string; data?: { sessionID?: string; info?: { id?: string } }; properties?: { sessionID?: string; info?: { id?: string } } };

export function attachSessionCleanup(
  event: { subscribe(options?: { signal?: AbortSignal }): AsyncIterable<CleanupEvent> },
  targets: CleanupTarget[],
): () => void {
  const controller = new AbortController();
  (async () => {
    for await (const e of event.subscribe({ signal: controller.signal })) {
      if (controller.signal.aborted || e.type !== "session.deleted") continue;
      const p = e.data ?? e.properties ?? {};
    const sessionID = p.sessionID ?? p.info?.id;
      if (!sessionID) continue;
      for (const t of targets) t.clear(sessionID);
    }
  })();
  return () => controller.abort();
}
