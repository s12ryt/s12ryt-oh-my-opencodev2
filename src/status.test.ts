// 檔案標註
// L8-L12  statusBlock：系統提示狀態列文字
// L14-L26 attachStatus：session context hook 推入狀態列
// L28-L37 rpcDefinition / rpcHandlers：供 TUI 查詢的 RPC 合約與處理器

import { describe, expect, it } from "bun:test";
import { attachStatus, rpcDefinition, rpcHandlers, statusBlock } from "./status";

const store = (flags: Record<string, boolean>) => ({ get: (key: string) => flags[key] ?? true });

describe("statusBlock", () => {
  it("starts with the status header and lists every feature", () => {
    const text = statusBlock(store({ inject: false, todoNudge: true }));
    expect(text.startsWith("[s12ryt-omo-v2 status]\n")).toBe(true);
    expect(text).toContain("inject: off");
    expect(text).toContain("todoNudge: on");
  });
});

describe("attachStatus", () => {
  it("registers a context hook that pushes the status block onto the system prompt", async () => {
    const fns: Record<string, (e: any) => void> = {};
    const session = { hook: async (name: string, fn: any) => { fns[name] = fn; return { dispose() {} }; } };
    await attachStatus(session as never, store({ inject: true }));
    expect(Object.keys(fns)).toEqual(["context"]);
    const e = { system: [{ type: "text", text: "base" }] };
    await fns.context(e);
    expect(e.system.length).toBe(2);
    expect(e.system[1].type).toBe("text");
    expect(e.system[1].text).toContain("inject: on");
  });
});

describe("rpc", () => {
  it("defines a status method under the plugin rpc id", () => {
    const def = rpcDefinition();
    expect(def.id).toBe("s12ryt-omo-v2");
    expect(Object.keys(def.methods)).toEqual(["status"]);
    expect(Object.keys(def.events)).toEqual([]);
  });

  it("status handler returns the formatted flags", async () => {
    const out = await rpcHandlers(store({ todoNudge: false })).status();
    expect(out.text).toContain("todoNudge: off");
  });
});
