// 功能索引
// L11-L25 fakeTuiCtx：收集 slot claim 與 dispose 狀態
// L27-L30 mock.module：以純物件 jsx 取代 host 提供的 @opentui/solid/jsx-runtime（測試不載入原生 core）
// L32   load：動態載入 ./tui（必須在 mock 之後）
// L34-L48 案例：id / setup 形態、setup 註冊 prompt.footer.status slot 並回傳 cleanup

import { describe, expect, it, mock } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

mock.module("@opentui/solid/jsx-runtime", () => ({
  jsx: (tag: string, props: unknown) => ({ tag, props }),
}));

const load = () => import("./tui");

describe("tui entry", () => {
  it("exposes the plugin id and a setup function", async () => {
    const tui = await load();
    expect(tui.default.id).toBe("s12ryt-oh-my-opencodev2");
    expect(typeof tui.default.setup).toBe("function");
  });
  it("claims the prompt footer status slot and returns a cleanup", async () => {
    const tui = (await load()).default;
    const { ctx, state } = fakeTuiCtx();
    const cleanup = await tui.setup(ctx as never);
    expect(state.claims.length).toBe(1);
    expect((state.claims[0] as { append?: string }).append).toBe("prompt.footer.status");
    const node = state.claims[0].render({}) as { tag: string; props: { children: string } };
    expect(node.tag).toBe("text");
    expect(node.props.children).toMatch(/^omo-v2/);
    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(state.disposed).toBe(true);
  });
});
