// 入口 smoke 測試
// L11-L79 fakeCtx：假 ctx（location / tool.transform + tool.hook（editor.list 可注入 host 既有工具）/ command / session.prompt + session.hook + session.synthetic / event.subscribe 可推送 / rpc.register / plugin.list）
// L81-L83 案例：plugin.id；L84-L137 案例：覆蓋 read/edit/webfetch、tool/session hook、事件訂閱 5 次、註冊 /stop-continuation /ralph-loop /cancel-ralph（/tk:<feature> 已移到 TUI）、idle 續作以 user prompt 注入（帶 omo_internal_initiator metadata）、R9 session.deleted 清理後可再次續作、cleanup；L139-L170 案例：ralph loop（/ralph-loop 啟動、idle 續作注入帶內部 metadata、/cancel-ralph 清除、完成 promise 結束）
// L171-L210 案例：E1 read 注入 README、E2 todoNudge off 不續作、系統提示狀態列、rpc status、context hook 刪 skill + 改名；L211-L232 案例：host 未提供 todo 工具（todowrite / TodoWrite）才自帶 TodoWrite、續作讀自身儲存並以 user prompt 注入、session.deleted 清 todo 檔
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin, { createPlugin } from "./index";

function fakeCtx(promptCalls: unknown[], synthCalls: unknown[], rpcDefs: unknown[], existing: Array<{ name: string }> = []) {
  const tools: Array<{ name: string; execute: (input: unknown, context: { sessionID: string }) => Promise<unknown> }> = [];
  const subscribes: unknown[] = [];
  const listeners: Array<(e: unknown) => void> = [];
  const pushEvent = (e: unknown) => listeners.forEach((l) => l(e));
  const removed: string[] = [];
  const added: string[] = [];
  const cmds: Array<{ name: string; execute: (inv: unknown) => Promise<void> }> = [];
  const hooks: Record<string, Array<(e: unknown) => unknown>> = {};
  const sessionHooks: Record<string, Array<(e: unknown) => unknown>> = {};
  const reg = () => ({ dispose: () => undefined });
  const ctx = {
    location: { directory: mkdtempSync(join(tmpdir(), "omo-index-")) },
    tool: {
      transform: async (fn: (ed: unknown) => void) => {
        fn({
          list: () => existing,
          remove: (id: string) => removed.push(id),
          add: (t: { name: string }) => { added.push(t.name); tools.push(t as (typeof tools)[number]); },
        });
        return reg();
      },
      hook: async (name: string, fn: (e: unknown) => unknown) => {
        (hooks[name] ??= []).push(fn);
        return reg();
      },
    },
    command: { transform: async (fn: (ed: unknown) => void) => {
      fn({ add: (c: (typeof cmds)[number]) => cmds.push(c) });
      return reg();
    } },
    session: {
      prompt: async (args: unknown) => void promptCalls.push(args),
      hook: async (name: string, fn: (e: unknown) => unknown) => {
        (sessionHooks[name] ??= []).push(fn);
        return reg();
      },
      synthetic: async (args: unknown) => {
        synthCalls.push(args);
        return {};
      },
    },
    event: {
      subscribe: (opts: unknown) => {
        subscribes.push(opts);
        const queue: unknown[] = [];
        listeners.push((e: unknown) => queue.push(e));
        return (async function* () {
          for (;;) {
            const next = queue.shift();
            if (next !== undefined) yield next;
            else await new Promise<void>((r) => setTimeout(r, 1));
          }
        })();
      },
    },
    plugin: { list: async () => [] },
    rpc: {
      register: async (def: unknown, handlers: unknown) => {
        rpcDefs.push({ def, handlers });
        return reg();
      },
    },
  };
  const runToolHook = (name: string, e: unknown) => Promise.all((hooks[name] ?? []).map((fn) => fn(e)));
  const runSessionHook = (name: string, e: unknown) => Promise.all((sessionHooks[name] ?? []).map((fn) => fn(e)));
  return { ctx, removed, added, tools, cmds, hooks, sessionHooks, runToolHook, runSessionHook, subscribes, pushEvent };
}

describe("plugin entry", () => {
  test("exports the plugin id", () => {
    expect(plugin.id).toBe("s12ryt-oh-my-opencodev2");
  });
  test("overrides read/edit/webfetch, registers hooks and commands, continues on idle via a user prompt, cleanup runs", async () => {
    const calls: unknown[] = [];
    const synth: unknown[] = [];
    const rpcDefs: unknown[] = [];
    const { ctx, removed, added, cmds, hooks, sessionHooks, runToolHook, runSessionHook, subscribes, pushEvent } = fakeCtx(calls, synth, rpcDefs);
    const cleanup = await createPlugin({ sleep: async () => {} }).setup(ctx as never);
    expect(subscribes.length).toBe(5);
    expect(removed).toEqual(["read", "edit", "webfetch"]);
    expect(added).toEqual(["read", "edit", "webfetch", "skill_find", "skill_use", "skill_resource", "TodoWrite"]);
    expect(Object.keys(hooks).sort()).toEqual(["execute.after", "execute.before"]);
    expect(Object.keys(sessionHooks).sort()).toEqual(["context", "experimental.idle"]);
    expect(sessionHooks.context.length).toBe(2);
    expect(cmds.map((c) => c.name)).toEqual(["stop-continuation", "ralph-loop", "cancel-ralph"]);

    const idle = (background: unknown[]) => runSessionHook("experimental.idle", { sessionID: "s1", background });
    await idle([]);
    expect(calls.length).toBe(0);
    await runToolHook("execute.after", {
      tool: "TodoWrite",
      status: "completed",
      sessionID: "s1",
      input: { todos: [{ content: "write tests", status: "pending" }] },
    });
    await idle([{ kind: "shell", sessionID: "s1", shellID: "sh", command: "x" }]);
    expect(calls.length).toBe(0);
    await idle([]);
    expect(synth.length).toBe(0);
    expect(calls.length).toBe(1);
    const nudge = calls[0] as { sessionID: string; text: string; metadata?: unknown };
    expect(nudge.sessionID).toBe("s1");
    expect(nudge.text).toContain("TODO CONTINUATION");
    expect(nudge.text).toContain("[pending] write tests");
    expect(nudge.text.includes("<!--")).toBe(false);
    expect(nudge.metadata).toEqual({ omo_internal_initiator: true });
    await cmds[0].execute({ sessionID: "s1", prompt: "/stop-continuation", delivery: { kind: "inbox" } });
    expect(calls.length).toBe(2);
    const stop = calls[1] as { text: string; metadata?: unknown };
    expect(stop.text).toContain("Stop all continuation mechanisms");
    expect(stop.metadata).toBeUndefined();

    pushEvent({ type: "session.deleted", data: { sessionID: "s1" } });
    await new Promise((r) => setTimeout(r, 15));
    await runToolHook("execute.after", {
      tool: "todowrite",
      status: "completed",
      sessionID: "s1",
      input: { todos: [{ content: "again", status: "pending" }] },
    });
    await idle([]);
    expect(calls.length).toBe(3);

    expect(typeof cleanup).toBe("function");
    await (cleanup as () => Promise<void>)();
  });

  test("ralph loop: /ralph-loop arms the loop, continues on idle, /cancel-ralph clears it, completion promise ends it", async () => {
    const calls: unknown[] = [];
    const { ctx, cmds, runSessionHook, pushEvent } = fakeCtx(calls, [], []);
    const cleanup = await createPlugin({ sleep: async () => {} }).setup(ctx as never);
    const stateFile = join((ctx.location as { directory: string }).directory, ".omo-v2", "ralph-loop.local.md");
    const command = (index: number, text: string) => cmds[index].execute({ sessionID: "s1", prompt: text, delivery: { kind: "inbox" } });
    const idle = () => runSessionHook("experimental.idle", { sessionID: "s1", background: [] });
    const lastPrompt = () => (calls.at(-1) as { text: string }).text;

    await command(1, '/ralph-loop "ship it" --max-iterations=2');
    expect(readFileSync(stateFile, "utf8")).toContain('session_id: "s1"');
    expect(lastPrompt()).toContain('<user-task>\n"ship it" --max-iterations=2\n</user-task>');
    await idle();
    expect(calls.length).toBe(2);
    expect(lastPrompt()).toContain("[SYSTEM DIRECTIVE: OH-MY-OPENCODE - RALPH LOOP 2/2]");
    expect((calls[0] as { metadata?: unknown }).metadata).toBeUndefined();
    expect((calls[1] as { metadata?: unknown }).metadata).toEqual({ omo_internal_initiator: true });

    await command(2, "/cancel-ralph");
    expect(existsSync(stateFile)).toBe(false);
    expect(lastPrompt()).toContain("Cancel the currently active Ralph Loop");
    await idle();
    expect(calls.length).toBe(3);

    await command(1, "/ralph-loop ship it again");
    pushEvent({ type: "session.text.delta", data: { sessionID: "s1", delta: "done <promise>DONE</promise>" } });
    await new Promise((r) => setTimeout(r, 15));
    await idle();
    expect(existsSync(stateFile)).toBe(false);
    expect(calls.length).toBe(4);
    await (cleanup as () => Promise<void>)();
  });
  test("injects README into read output, honors todoNudge off, pushes status block, exposes rpc status", async () => {
    const calls: unknown[] = [];
    const synth: unknown[] = [];
    const rpcDefs: Array<{ def: { id: string; methods: Record<string, unknown> }; handlers: { status: () => Promise<{ text: string }> } }> = [];
    const { ctx, hooks, runToolHook, runSessionHook } = fakeCtx(calls, synth, rpcDefs);
    writeFileSync(join(ctx.location.directory, "README.md"), "root readme");
    mkdirSync(join(ctx.location.directory, ".omo-v2"), { recursive: true });
    writeFileSync(join(ctx.location.directory, ".omo-v2", "flags.json"), JSON.stringify({ inject: true, todoNudge: false }));
    await plugin.setup(ctx as never);

    const read = { tool: "read", status: "completed", sessionID: "s1", input: { filePath: join(ctx.location.directory, "a.txt") }, result: { content: [{ type: "text", text: "body" }] } };
    await runToolHook("execute.after", read);
    expect((read.result as { content: Array<{ text: string }> }).content[0].text).toContain("[Project README:");
    expect((read.result as { content: Array<{ text: string }> }).content[0].text).toContain("root readme");

    await runToolHook("execute.after", {
      tool: "todowrite",
      status: "completed",
      sessionID: "s1",
      input: { todos: [{ content: "write tests", status: "pending" }] },
    });
    await runSessionHook("experimental.idle", { sessionID: "s1", background: [] });
    expect(synth.length).toBe(0);

    const e = { system: [] as Array<{ type: string; text: string }>, tools: { skill: { name: "skill" }, read: { name: "read" }, milestone_artifact_search: { name: "milestone_artifact_search" } } as Record<string, unknown> };
    await runSessionHook("context", e);
    expect(e.system.length).toBe(1);
    expect(e.system[0].text).toContain("inject: on");
    expect(e.system[0].text).toContain("todoNudge: off");
    expect(e.tools.skill).toBeUndefined();
    expect(e.tools.read).toBeDefined();
    expect(e.tools.artifact_search).toEqual({ name: "artifact_search" });
    expect(e.tools.milestone_artifact_search).toBeUndefined();

    expect(rpcDefs.length).toBe(1);
    expect(rpcDefs[0].def.id).toBe("s12ryt-omo-v2");
    expect(Object.keys(rpcDefs[0].def.methods)).toEqual(["status"]);
    expect((await rpcDefs[0].handlers.status()).text).toContain("todoNudge: off");
    expect(hooks["execute.after"]?.length).toBeGreaterThan(0);
  });
  test("registers its own TodoWrite only when the host provides no todo tool, and continues from the stored list", async () => {
    const prompts: unknown[] = [];
    const a = fakeCtx(prompts, [], []);
    await createPlugin({ sleep: async () => {} }).setup(a.ctx as never);
    const todo = a.tools.find((t) => t.name === "TodoWrite")!;
    await todo.execute({ todos: [{ content: "stored task", status: "pending" }] }, { sessionID: "ses_9" });
    const file = join(a.ctx.location.directory, ".omo-v2", "todos", "v2-c2VzXzk.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual([{ content: "stored task", status: "pending" }]);
    await a.runSessionHook("experimental.idle", { sessionID: "ses_9", background: [] });
    expect(prompts.length).toBe(1);
    expect((prompts[0] as { sessionID: string; text: string }).sessionID).toBe("ses_9");
    expect((prompts[0] as { text: string }).text).toContain("[pending] stored task");
    expect((prompts[0] as { metadata?: unknown }).metadata).toEqual({ omo_internal_initiator: true });
    a.pushEvent({ type: "session.deleted", data: { sessionID: "ses_9" } });
    await new Promise((r) => setTimeout(r, 15));
    expect(existsSync(file)).toBe(false);
    for (const existing of ["todowrite", "TodoWrite"]) {
      const b = fakeCtx([], [], [], [{ name: "bash" }, { name: existing }]);
      await plugin.setup(b.ctx as never);
      expect(b.added.filter((name) => name === "TodoWrite")).toEqual([]);
    }
  });
});
