// 功能索引
// L10-L14  imports
// L16     sleep；L18-L20 型別：Claim / Layer / SelectCall
// L22-L54  fakeTuiCtx：收集 slot claim / keymap layer / dialog.select 呼叫；theme 提供與 host 相同的 surface() 形狀
// L56-L66  nodes / texts / bullets：走訪 mock jsx 產生的元素樹
// L68-L70  mock.module：以純物件 jsx 取代 host 提供的 @opentui/solid/jsx-runtime（測試不載入原生 core）
// L72   load：動態載入 ./tui（必須在 mock 之後）
// L74-L135 案例：id / setup 形態、footer 列、開關變更後刷新、/omo 指令、無 location 不註冊

import { describe, expect, it, mock } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toggleFlag } from "./statusline";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Claim = { render: (input: unknown) => unknown; append?: string };
type Layer = { mode?: string; commands: Array<{ slash?: { name: string }; palette?: boolean; run: () => Promise<void> }> };
type SelectCall = { title: string; options: unknown[] };

function fakeTuiCtx(picks: Array<string | undefined> = [], directory = mkdtempSync(join(tmpdir(), "omo-tui-"))) {
  const claims: Claim[] = [];
  const layers: Layer[] = [];
  const selects: SelectCall[] = [];
  const state = { disposed: false, claims, layers, selects };
  const palette = { text: { base: "base", muted: "muted", feedback: { success: { base: "green" } } } };
  const ctx = {
    options: { pollMs: 5 },
    location: { directory },
    theme: { ...palette, surface: () => palette },
    ui: {
      slot(claim: Claim) {
        claims.push(claim);
        return () => {
          state.disposed = true;
        };
      },
      dialog: {
        async select(options: SelectCall) {
          selects.push(options);
          return picks.shift();
        },
      },
    },
    keymap: {
      layer(factory: () => Layer) {
        layers.push(factory());
        return () => {};
      },
    },
  };
  return { ctx, state };
}

type El = { tag: string; props: { children?: unknown; style?: { fg?: string } } };
function nodes(el: unknown, out: El[] = []): El[] {
  if (Array.isArray(el)) el.forEach((child) => nodes(child, out));
  else if (el && typeof el === "object" && "tag" in el) {
    out.push(el as El);
    nodes((el as El).props.children, out);
  }
  return out;
}
const texts = (el: unknown) => nodes(el).flatMap((n) => (typeof n.props.children === "string" ? [n.props.children] : []));
const bullets = (el: unknown) => nodes(el).filter((n) => n.tag === "text" && n.props.children === "•");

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

  it("renders the footer as one row: label plus a coloured bullet, name and state per feature", async () => {
    const tui = (await load()).default;
    const { ctx, state } = fakeTuiCtx();
    const cleanup = await tui.setup(ctx as never);
    expect(state.claims.length).toBe(1);
    expect(state.claims[0].append).toBe("prompt.footer.status");
    const row = state.claims[0].render({}) as El;
    expect(row.tag).toBe("box");
    expect(texts(row).join(" ")).toBe("omo-v2 • inject on • todoNudge on");
    expect(bullets(row).map((b) => b.props.style?.fg)).toEqual(["green", "green"]);
    expect(typeof cleanup).toBe("function");
    (cleanup as () => void)();
    expect(state.disposed).toBe(true);
  });

  it("refreshes the row after the flag file changes and dims switched-off features", async () => {
    const tui = (await load()).default;
    const directory = mkdtempSync(join(tmpdir(), "omo-tui-"));
    const { ctx, state } = fakeTuiCtx([], directory);
    const cleanup = await tui.setup(ctx as never);
    toggleFlag(join(directory, ".omo-v2", "flags.json"), "inject");
    await sleep(30);
    const row = state.claims[0].render({}) as El;
    expect(texts(row).join(" ")).toBe("omo-v2 • inject off • todoNudge on");
    expect(bullets(row).map((b) => b.props.style?.fg)).toEqual(["muted", "green"]);
    (cleanup as () => void)();
  });

  it("registers /omo which toggles features through dialog.select until dismissed", async () => {
    const tui = (await load()).default;
    const { ctx, state } = fakeTuiCtx(["inject", undefined]);
    const cleanup = await tui.setup(ctx as never);
    expect(state.layers.length).toBe(1);
    expect(state.layers[0].mode).toBe("global");
    const command = state.layers[0].commands[0];
    expect(command.slash?.name).toBe("omo");
    expect(command.palette).toBe(true);
    await command.run();
    expect(state.selects.length).toBe(2);
    expect(state.selects[0].options[0]).toEqual({ title: "inject", description: "README / AGENTS / rules 注入", footer: "on", value: "inject" });
    expect(state.selects[1].options[0]).toMatchObject({ title: "inject", footer: "off" });
    const written = JSON.parse(readFileSync(join(ctx.location.directory, ".omo-v2", "flags.json"), "utf8"));
    expect(written).toEqual({ inject: false, todoNudge: true });
    (cleanup as () => void)();
  });

  it("registers nothing when the context has no location", async () => {
    const tui = (await load()).default;
    const { ctx, state } = fakeTuiCtx();
    (ctx as { location?: unknown }).location = undefined;
    expect(await tui.setup(ctx as never)).toBeUndefined();
    expect(state.claims.length).toBe(0);
    expect(state.layers.length).toBe(0);
  });
});
