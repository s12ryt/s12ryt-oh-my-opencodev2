// 檔頭標註
// L7-L14 renameTool：在 context 事件內把 tools[from] 以 to 重建並刪除舊名（G 組 milestone_artifact_search → artifact_search）

export type ToolMapEvent = { tools: Record<string, unknown> };

export function renameTool(event: ToolMapEvent, from: string, to: string): boolean {
  const tool = event.tools[from];
  if (!tool || typeof tool !== "object") return false;
  event.tools[to] = { ...(tool as Record<string, unknown>), name: to };
  delete event.tools[from];
  return true;
}
