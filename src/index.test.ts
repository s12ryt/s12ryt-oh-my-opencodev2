// 入口 smoke 測試
// L12-L74 fakeCtx：假 ctx（location / tool.transform + tool.hook / command / session.prompt + session.hook + session.synthetic / event.subscribe 可推送 / rpc.register / plugin.list）
// L77-L79 案例：plugin.id；L80-L139 案例：覆蓋 read/edit/webfetch、tool/session hook、事件訂閱 3 次、/tk /tk:<feature> /ralph-loop /cancel-ralph、idle 續作走 synthetic、R9 session.deleted 清理後可再次續作、cleanup 可執行
// L141-L181 案例：E1 read 注入 README、E2 todoNudge off 不續作、系統提示狀態列、rpc status、context hook 刪 skill + 改名

import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin from "./index";

function fakeCtx(promptCalls: unknown[], synthCalls: unknown[], rpcDefs: unknown[]) {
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
        fn({ remove: (id: string) => removed.push(id), add: (t: { name: string }) => added.push(t.name) });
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
  return { ctx, removed, added, cmds, hooks, sessionHooks, runToolHook, runSessionHook, subscribes, pushEvent };
}

describe("plugin entry", () => {
  test("exports the plugin id", () => {
    expect(plugin.id).toBe("s12ryt-oh-my-opencodev2");
  });
  test("overrides read/edit/webfetch, registers hooks and commands, continues on idle via synthetic, cleanup runs", async () => {
    const calls: unknown[] = [];
    const synth: unknown[] = [];
    const rpcDefs: unknown[] = [];
    const { ctx, removed, added, cmds, hooks, sessionHooks, runToolHook, runSessionHook, subscribes, pushEvent } = fakeCtx(calls, synth, rpcDefs);
    const cleanup = await plugin.setup(ctx as never);
    expect(subscribes.length).toBe(3);
    expect(removed).toEqual(["read", "edit", "webfetch"]);
    expect(added).toEqual(["read", "edit", "webfetch", "skill_find", "skill_use", "skill_resource"]);
    expect(Object.keys(hooks).sort()).toEqual(["execute.after", "execute.before"]);
    expect(Object.keys(sessionHooks).sort()).toEqual(["context", "experimental.idle"]);
    expect(sessionHooks.context.length).toBe(2);
    expect(cmds.map((c) => c.name)).toEqual(["tk", "tk:inject", "tk:todoNudge", "ralph-loop", "cancel-ralph"]);

    await cmds[0].execute({ sessionID: "s1", prompt: "/tk status", delivery: { kind: "inbox" } });
    expect(calls.length).toBe(1);
    const args = calls[0] as { sessionID: string; text: string; delivery: unknown };
    expect(args.sessionID).toBe("s1");
    expect(args.text).toContain("inject");
    expect(args.delivery).toEqual({ kind: "inbox" });

    const idle = (background: unknown[]) => runSessionHook("experimental.idle", { sessionID: "s1", background });
    await idle([]);
    expect(synth.length).toBe(0);
    await runToolHook("execute.after", {
      tool: "todowrite",
      status: "completed",
      sessionID: "s1",
      input: { todos: [{ content: "write tests", status: "pending" }] },
    });
    await idle([{ kind: "shell" }]);
    expect(synth.length).toBe(0);
    await idle([]);
    expect(synth.length).toBe(1);
    const nudge = synth[0] as { sessionID: string; text: string };
    expect(nudge.sessionID).toBe("s1");
    expect(nudge.text).toContain("TODO CONTINUATION");
    expect(nudge.text).toContain("[pending] write tests");

    await cmds[2].execute({ sessionID: "s1", prompt: "/tk:todoNudge", delivery: { kind: "inbox" } });
    expect((calls[1] as { text: string }).text).toBe("todoNudge: off");
    await cmds[2].execute({ sessionID: "s1", prompt: "/tk:todoNudge", delivery: { kind: "inbox" } });
    expect((calls[2] as { text: string }).text).toBe("todoNudge: on");
    await cmds[4].execute({ sessionID: "s1", prompt: "/cancel-ralph", delivery: { kind: "inbox" } });
    expect(calls.length).toBe(4);
    expect((calls[3] as { text: string }).text).toContain("cancelled");
    await idle([]);
    expect(synth.length).toBe(1);

    pushEvent({ type: "session.deleted", data: { sessionID: "s1" } });
    await new Promise((r) => setTimeout(r, 15));
    await runToolHook("execute.after", {
      tool: "todowrite",
      status: "completed",
      sessionID: "s1",
      input: { todos: [{ content: "again", status: "pending" }] },
    });
    await idle([]);
    expect(synth.length).toBe(2);

    expect(typeof cleanup).toBe("function");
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

    const read = { tool: "read", status: "completed", sessionID: "s1", input: { filePath: join(ctx.location.directory, "a.txt") }, result: { output: "body" } };
    await runToolHook("execute.after", read);
    expect((read.result as { output: string }).output).toContain("[Project README:");
    expect((read.result as { output: string }).output).toContain("root readme");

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
});
