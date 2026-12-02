// 功能索引
// L10-L15  fakeTuiCtx：收集 slot claim 與 dispose 狀態
// L17-L29  案例：id / setup 形態、setup 註冊 prompt.footer.status slot 並回傳 cleanup

import { describe, expect, it } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tui from "./tui";

function fakeTuiCtx() {
  const claims: Array<{ render: (input: unknown) => unknown }> = [];
  const state = { disposed: false, claims };
  const ctx = {
    location: { directory: mkdtempSync(join(tmpdir(), "omo-tui-")) },
    ui: {
      slot(claim: { render: (input: unknown) => unknown }) {
        claims.push(claim);
        return () => {
          state.disposed = true;
        };
      },
    },
  };
  return { ctx, state };
}

describe("tui entry", () => {
  it("exposes the plugin id and a setup function", () => {
    expect(tui.id).toBe("s12ryt-oh-my-opencodev2");
    expect(typeof tui.setup).toBe("function");
  });
  it("claims the prompt footer status slot and returns a cleanup", async () => {
    const { ctx, state } = fakeTuiCtx();
    const cleanup = await tui.setup(ctx as never);
    expect(state.claims.length).toBe(1);
    expect((state.claims[0] as { append?: string }).append).toBe("prompt.footer.status");
    expect(state.claims[0].render({})).toBeDefined();
    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(state.disposed).toBe(true);
  });
});
