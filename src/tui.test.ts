// src/tui.test.ts — TUI 入口測試（側欄開關列 + Todo 清單（排在內建 MCP 之後）+ /omo 對話框 + /tk:<feature> TUI 端切換）
// L8 mock / L12-L17 helpers（El、strings、find）/ L20-L38 fakeTuiCtx（含 toast）/ L40-L42 helpers / L45-L48 案例 1 / L50-L71 案例 2 / L73-L107 案例 3 / L109-L119 案例 4 / L121-L129 案例 5 / L131-L144 案例 6 / L146-L161 案例 7 / L163-L170 案例 8
import { describe, expect, mock, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
    expect(text).toContain("inject");
    expect(text).toContain("todoNudge");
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
    const todoHeader = () => find(tree, (e: El) => e.tag === "box" && e.props.onMouseDown && strings(e).includes("Todo"))[0];
    todoHeader().props.onMouseDown();
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(todoHeader())).toEqual(["▶", "Todo", " (2 remaining)"]);
    expect(strings(tree).join(" ")).not.toContain("ship it");
    todoHeader().props.onMouseDown();
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(tree).join(" ")).toContain("ship it");
    save([{ content: "ship it", status: "completed" }, { content: "rest", status: "pending" }]);
    await sleep(30);
    tree = claims[0].render({ sessionID: "s1" });
    expect(strings(todoHeader())).toEqual(["Todo"]);
    expect(strings(tree).join(" ")).toContain("[✓] ship it");
    expect(strings(claims[0].render({ sessionID: "s2" })).join(" ")).not.toContain("Todo");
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
    expect(after.map((r) => strings(r).join(" "))).toEqual(["• inject off", "• todoNudge on"]);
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
    expect(selects[0].options[0]).toEqual({ title: "inject", description: "README / AGENTS / rules 注入", footer: "on", value: "inject" });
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
    toggles[0].run();
    expect(JSON.parse(readFileSync(flagsFile(directory), "utf8"))).toEqual({ inject: false, todoNudge: true });
    expect(toasts).toEqual([{ message: "inject: off" }]);
    expect(strings(claims[0].render({ sessionID: "s1" })).join(" ")).toContain("• inject off");
    toggles[0].run();
    expect(JSON.parse(readFileSync(flagsFile(directory), "utf8"))).toEqual({ inject: true, todoNudge: true });
    expect(toasts[1]).toEqual({ message: "inject: on" });
    toggles[1].run();
    expect(toasts[2]).toEqual({ message: "todoNudge: off" });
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
