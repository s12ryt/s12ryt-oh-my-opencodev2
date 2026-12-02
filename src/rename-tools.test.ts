// 檔頭標註
// L7-L11  renameTool：來源工具存在時改名並刪舊名，其他工具保留
// L13-L17 renameTool：來源工具不存在時不動任何工具

import { describe, expect, it } from "bun:test";
import { renameTool } from "./rename-tools";

describe("renameTool", () => {
  it("renames an existing tool, drops the old name and keeps the others", () => {
    const tools: Record<string, unknown> = {
    read: { name: "read" },
    milestone_artifact_search: { name: "milestone_artifact_search", description: "x" },
  };
  const event = { tools };
    expect(renameTool(event, "milestone_artifact_search", "artifact_search")).toBe(true);
    expect(event.tools.artifact_search).toEqual({ name: "artifact_search", description: "x" });
    expect(event.tools.milestone_artifact_search).toBeUndefined();
    expect(event.tools.read).toEqual({ name: "read" });
  });

  it("leaves tools untouched when the source tool is missing", () => {
    const event = { tools: { read: { name: "read" } } };
    expect(renameTool(event, "milestone_artifact_search", "artifact_search")).toBe(false);
    expect(Object.keys(event.tools)).toEqual(["read"]);
  });
});
