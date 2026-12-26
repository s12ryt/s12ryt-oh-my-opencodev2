// src/tui.test.ts — TUI 入口測試（側欄開關列 + Todo 清單（排在內建 MCP 之後）+ /omo 對話框 + /tk:<feature> TUI 端切換）
// L8 mock / L10-L18 load、sleep 與 helpers（El、strings、find）/ L20-L40 palette 與 fakeTuiCtx（含 toast）/ L41-L43 flagsFile、isRow、bullet / L46-L50 id 與 setup / L51-L74 側欄區塊 / L75-L131 todo 清單 / L132-L143 點列切換 / L144-L153 折疊 / L154-L168 /omo 對話框 / L169-L186 /tk 切換 / L187-L218 toast 佇列 / L219-L226 無 location 不佔位
import { describe, expect, mock, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cancelToasts, countdownToasts, queueToasts } from "./toast-queue";

mock.module("@opentui/solid/jsx-runtime", () => ({ jsx: (tag: string, props: any) => ({ tag, props }) }));
const load = () => import("./tui");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type El = { tag: string; props: any };
const strings = (el: any): string[] =>
  typeof el === "string" ? [el] : Array.isArray(el) ? el.flatMap(strings) : el && typeof el === "object" && "tag" in el ? strings(el.props?.children) : [];
const find = (el: any, pred: (e: El) => boolean): El[] =>
  Array.isArray(el) ? el.flatMap((x) => find(x, pred))
  : el && typeof el === "object" && "tag" in el ? [...(pred(el) ? [el] : []), ...find(el.props?.children, pred)] : [];

const palette = { text: { base: "base", muted: "muted", faint: "faint", feedback: { success: { base: "green" }, warning: { base: "yellow" } } } };
function fakeTuiCtx(picks: Array<string | undefined> = []) {
  const directory = mkdtempSync(join(tmpdir(), "omo-tui-"));
  const claims: any[] = [];
  const selects: any[] = [];
  const layers: any[] = [];
  const toasts: any[] = [];
  const state = { disposed: false };
  const ctx = {
    options: { pollMs: 5 },
    location: { directory },
    theme: { ...palette, surface: () => palette },
    ui: {
      slot(claim: any) { claims.push(claim); return () => { state.disposed = true; }; },
      dialog: { async select(options: any) { selects.push(options); return picks.shift(); } },
      toast: { show(options: any) { toasts.push(options); } },
    },
    keymap: { layer(factory: any) { layers.push(factory()); return () => {}; } },
  };
  return { ctx, claims, selects, layers, state, directory, toasts };
}
const flagsFile = (directory: string) => join(directory, ".omo-v2", "flags.json");
const isRow = (e: El) => e.tag === "box" && typeof e.props.onMouseUp === "function";
const bullet = (row: El) => find(row, (e) => e.tag === "text" && e.props.children === "•")[0];

describe("tui plugin", () => {
  test("exposes id and setup", async () => {
    const tui = await load();
    expect(tui.default.id).toBe("s12ryt-oh-my-opencodev2");
    expect(typeof tui.default.setup).toBe("function");
  });
  test("renders a sidebar section after the built-in ones, styled like the MCP list, and claims no footer", async () => {
    const { ctx, claims, state } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    expect(claims).toHaveLength(1);
    expect(claims[0].append).toBe("sidebar.content");
    expect(claims[0].prepend).toBeUndefined();
    const row = claims[0].render({ sessionID: "s1" });
    const text = strings(row);
    expect(text).toContain("omo-v2");
    expect(text).toContain("▼");
    expect(text.filter((s) => s === "•")).toHaveLength(2);
    expect(text.filter((s) => s === "on")).toHaveLength(2);
    expect(text.some((s) => s.includes("Todo"))).toBe(false);
    expect(text).toContain("讀檔自動附上 README");
    expect(text).toContain("todo 自動續作");
    expect(text.some((s) => s === "inject" || s === "todoNudge")).toBe(false);
    const rows = find(row, isRow);
    expect(rows.map((r) => bullet(r).props.style.fg)).toEqual(["green", "green"]);
    expect(find(row, (e) => e.tag === "box" && e.props.onMouseDown)).toHaveLength(1);
    expect(typeof cleanup).toBe("function");
    cleanup();
    expect(state.disposed).toBe(true);
  });
  test("shows the session's todo list under the switches, host-style", async () => {
    const { ctx, claims, directory } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    const file = join(directory, ".omo-v2", "todos", "s1.json");
    const save = (todos: unknown[]) => writeFileSync(file, JSON.stringify(todos));
    mkdirSync(join(directory, ".omo-v2", "todos"), { recursive: true });
    save([
      { content: "write tests", status: "completed" }, { content: "make it pass", status: "in_progress" },
      { content: "ship it", status: "pending" }, { content: "old idea", status: "cancelled" },
    ]);
    claims[0].render({ sessionID: "s1" });
    await sleep(30);
    let tree = claims[0].render({ sessionID: "s1" });
    const all = strings(tree);
    const text = all.join(" ");
    for (const row of ["[✓] write tests", "[•] make it pass", "[ ] ship it", "[-] old idea"]) expect(text).toContain(row);
    expect(all.indexOf("omo-v2")).toBeLessThan(all.indexOf("Todo"));
    const fgOf = (content: string) => find(tree, (e: El) => e.tag === "text" && e.props.children === content)[0].props.style.fg;
    expect([fgOf("make it pass"), fgOf("old idea"), fgOf("ship it")]).toEqual(["yellow", "faint", "muted"]);
    const completed = find(tree, (e) => e.tag === "text" && e.props.children === "write tests")[0];
    expect(completed.props.style.strikethrough).toBe(true);
    const cancelled = find(tree, (e) => e.tag === "text" && e.props.children === "old idea")[0];
    expect(cancelled.props.style.strikethrough).toBe(true);
    const todoHeader = () => find(tree, (e: El) => e.tag === "box" && e.props.onMouseDown && strings(e).includes("Todo"))[0];
    todoHeader().props.onMouseDown();
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(todoHeader())).toEqual(["▶", "Todo", " (2 remaining)"]);
    expect(strings(tree).join(" ")).not.toContain("ship it");
    mkdirSync(join(directory, ".omo-v2", "todos"), { recursive: true });
    writeFileSync(join(directory, ".omo-v2", "todos", "s2.json"), JSON.stringify([
      { content: "other session one", status: "pending" },
      { content: "other session two", status: "pending" },
      { content: "other session three", status: "pending" },
    ]));
    tree = claims[0].render({ sessionID: "s2" });
    await sleep(30);
    tree = claims[0].render({ sessionID: "s2" });
    expect(strings(tree).join(" ")).toContain("[ ] other session one");
    expect(strings(tree)).toContain("▼");
    tree = claims[0].render({ sessionID: "s1" });
    await sleep(30);
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(tree)).toContain("▶");
    todoHeader().props.onMouseDown();
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(tree).join(" ")).toContain("ship it");
    save([{ content: "ship it", status: "completed" }, { content: "rest", status: "pending" }]);
    await sleep(30);
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(todoHeader())).toEqual(["Todo"]);
    expect(strings(tree).join(" ")).toContain("[✓] ship it");
    claims[0].render({ sessionID: "s2" });
    await sleep(30);
    expect(strings(claims[0].render({ sessionID: "s2" })).join(" ")).toContain("other session one");
    cleanup();
  });
  test("clicking a row toggles that feature and the bullet turns grey", async () => {
    const { ctx, claims, directory } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    const rows = find(claims[0].render({ sessionID: "s1" }), isRow);
    rows[0].props.onMouseUp();
    expect(JSON.parse(readFileSync(flagsFile(directory), "utf8"))).toEqual({ inject: false, todoNudge: true });
    const after = find(claims[0].render({ sessionID: "s1" }), isRow);
    expect(after.map((r) => strings(r).join(" "))).toEqual(["• 讀檔自動附上 README off", "• todo 自動續作 on"]);
    expect(after.map((r) => bullet(r).props.style.fg)).toEqual(["muted", "green"]);
    cleanup();
  });
  test("clicking the header collapses the rows and shows the on count", async () => {
    const { ctx, claims } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    const header = find(claims[0].render({ sessionID: "s1" }), (e) => e.tag === "box" && e.props.onMouseDown)[0];
    header.props.onMouseDown();
    const text = strings(claims[0].render({ sessionID: "s1" }));
    expect(text).toEqual(["▶", "omo-v2", " (2 on)"]);
    cleanup();
  });
  test("/omo dialog toggles features and reopens until escape", async () => {
    const { ctx, selects, layers, directory } = fakeTuiCtx(["inject", undefined]);
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    expect(layers).toHaveLength(1);
    expect(layers[0].mode).toBe("global");
    expect(layers[0].commands[0].slash.name).toBe("omo");
    expect(layers[0].commands[0].palette).toBe(true);
    await layers[0].commands[0].run();
    expect(selects).toHaveLength(2);
    expect(selects[0].options[0]).toEqual({ title: "讀檔自動附上 README", description: "agent 第一次讀檔時，自動把專案的 README / AGENTS / 規則檔內容一起附上", footer: "on", value: "inject" });
    expect(selects[1].options[0].footer).toBe("off");
    expect(JSON.parse(readFileSync(flagsFile(directory), "utf8"))).toEqual({ inject: false, todoNudge: true });
    cleanup();
  });
  test("/tk:<feature> toggles from the TUI: writes flags and shows a toast, never prompts the agent", async () => {
    const { ctx, claims, layers, directory, toasts } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    const toggles = layers[0].commands.filter((c: any) => c.slash?.name.startsWith("tk:"));
    expect(toggles.map((c: any) => c.slash.name)).toEqual(["tk:inject", "tk:todoNudge"]);
    expect(toggles.map((c: any) => c.title)).toEqual(["omo-v2: toggle 讀檔自動附上 README", "omo-v2: toggle todo 自動續作"]);
    toggles[0].run();
    expect(JSON.parse(readFileSync(flagsFile(directory), "utf8"))).toEqual({ inject: false, todoNudge: true });
    expect(toasts).toEqual([{ message: "讀檔自動附上 README: off" }]);
    expect(strings(claims[0].render({ sessionID: "s1" })).join(" ")).toContain("• 讀檔自動附上 README off");
    toggles[0].run();
    expect(JSON.parse(readFileSync(flagsFile(directory), "utf8"))).toEqual({ inject: true, todoNudge: true });
    expect(toasts[1]).toEqual({ message: "讀檔自動附上 README: on" });
    toggles[1].run();
    expect(toasts[2]).toEqual({ message: "todo 自動續作: off" });
    cleanup();
  });
  test("shows queued toasts once they are due, each exactly once", async () => {
    const { ctx, claims, directory, toasts } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    const now = Date.now();
    queueToasts(join(directory, ".omo-v2", "toasts.json"), countdownToasts("s1", now, 3), now);
    claims[0].render({ sessionID: "s1" });
    await sleep(30);
    claims[0].render({ sessionID: "s1" });
    await sleep(30);
    expect(toasts).toEqual([{ title: "Todo Continuation", message: "Resuming in 2s... (3 tasks remaining)", variant: "warning", duration: 900 }]);
    await sleep(1100);
    claims[0].render({ sessionID: "s1" });
    await sleep(30);
    expect(toasts.map((t) => t.message)).toEqual(["Resuming in 2s... (3 tasks remaining)", "Resuming in 1s... (3 tasks remaining)"]);
    cleanup();
  });
  test("never shows a toast that was cancelled before it was due", async () => {
    const { ctx, claims, directory, toasts } = fakeTuiCtx();
    const tui = await load();
    const cleanup = tui.default.setup(ctx as never) as unknown as () => void;
    const file = join(directory, ".omo-v2", "toasts.json");
    const now = Date.now();
    queueToasts(file, countdownToasts("s1", now + 80, 2), now);
    cancelToasts(file, "s1", now);
    claims[0].render({ sessionID: "s1" });
    await sleep(200);
    claims[0].render({ sessionID: "s1" });
    await sleep(30);
    expect(toasts).toEqual([]);
    cleanup();
  });
  test("without a location nothing is claimed", async () => {
    const { ctx, claims, layers } = fakeTuiCtx();
    const tui = await load();
    const noLocation = { ...ctx, location: undefined };
    expect(tui.default.setup(noLocation as never)).toBeUndefined();
    expect(claims).toHaveLength(0);
    expect(layers).toHaveLength(0);
  });
});
