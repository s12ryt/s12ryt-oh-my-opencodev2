// s12ryt-oh-my-opencodev2 入口（omo 功能的 V2 移植）
// L32    plugin id 常數
// L36-L111 setup：flags 持久化、skill 掃描、A2–A7 工具治理 hook、E1 read 注入（受 inject 開關）、B todo 續作（experimental.idle + synthetic，受 todoNudge 開關、idle 時讀自身 todo 儲存、claim 防多實例重複）、
//                C 桌面通知（session.idle 延遲通知 + 子 session 背景任務 → 父 session synthetic；question 工具呼叫 → execute.before hook 立即通知；claim 防多實例重複）、F 相依套件更新檢查、狀態列（系統提示 context hook + rpc status）、
//                D context hook 刪除內建 skill 工具 + G milestone_artifact_search 改名 artifact_search、覆蓋 read/edit/webfetch、註冊 skill 三工具、host 未提供 todo 工具時自帶 TodoWrite（與 host 不同名，不喚醒內建 Todo 側欄）、/ralph-loop、/cancel-ralph（/tk:<feature> 改由 TUI 端處理，不送訊息給 agent）、
//                R9 session.deleted 統一清理（continuation / todo 檔 / write-guard / inject 快取）、cleanup
import { Plugin } from "@opencode/plugin";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createFlagStore } from "./flags";
import { attachBashGuard } from "./hooks/bash-guard";
import { attachRecovery } from "./hooks/recovery";
import { attachTruncator } from "./hooks/truncate";
import { attachWriteGuard } from "./hooks/write-guard";
import { makeWebfetchTool } from "./hooks/webfetch";
import { attachInjectors } from "./inject";
import { makeRalphCommands } from "./ralph-command";
import { attachNotifications } from "./notify";
import { claimOnce } from "./claim";
import { makeSkillTools, removeBuiltinSkill, scanSkills } from "./skill-tools";
import { renameTool } from "./rename-tools";
import { attachSessionCleanup } from "./session-cleanup";
import { attachStatus, rpcDefinition, rpcHandlers } from "./status";
import { attachTodoContinuation, createContinuationState, getIncompleteCount } from "./todo-continuation";
import type { CommandInvocation } from "./types";
import { makeEditTool } from "./tools/edit";
import { makeReadTool } from "./tools/read";
import { loadTodos, makeTodoTool, removeTodos } from "./tools/todo";
import { attachUpdateCheck } from "./update-check";

export const ID = "s12ryt-oh-my-opencodev2";

export default Plugin.define({
  id: ID,
  async setup(ctx) {
    const dataDir = join(ctx.location.directory, ".omo-v2");
    const store = createFlagStore(join(dataDir, "flags.json"));
    const continuation = createContinuationState();
    const todosDir = join(dataDir, "todos");
    const skills = scanSkills([
      join(ctx.location.directory, ".opencode", "skills"),
      join(homedir(), ".claude", "skills"),
      join(homedir(), ".agents", "skills"),
      join(homedir(), ".config", "opencode", "skills"),
    ].filter(existsSync));
    const skillTools = makeSkillTools(skills, (sessionID, text) => ctx.session.synthetic({ sessionID, text }));
    const reply = (sessionID: string, text: string, delivery: CommandInvocation["delivery"]) =>
      ctx.session.prompt({ sessionID, text, delivery: delivery as never }).then(() => undefined);
    const disposeWriteGuard = await attachWriteGuard(ctx.tool as never);
    const disposeNotifications = await attachNotifications(ctx.event as never, ctx.session as never, {
      tool: ctx.tool as never,
      hasPendingWork: async (sessionID) => {
        const s = continuation.get(sessionID);
        return !!s && getIncompleteCount(s.todos ?? []) > 0;
      },
    });
    const disposeContinuation = await attachTodoContinuation(
      ctx.session as never,
      ctx.tool as never,
      continuation,
      (sessionID, text) => (store.get("todoNudge") ? ctx.session.synthetic({ sessionID, text }) : Promise.resolve()),
      { todos: (id) => loadTodos(todosDir, id) },
    );
    const disposeUpdateCheck = attachUpdateCheck({
      event: ctx.event as never,
      pluginList: () => ctx.plugin.list().then((r) => r.data),
      notify: (sessionID, text) => ctx.session.synthetic({ sessionID, text, resume: false }),
    });
    const injectReg = await attachInjectors(ctx.tool as never, store, { rootDir: ctx.location.directory });
    const disposeSessionCleanup = attachSessionCleanup(ctx.event as never, [
      { clear: (id) => continuation.clear(id) },
      { clear: (id) => removeTodos(todosDir, id) },
      { clear: (id) => disposeWriteGuard.guard.clear(id) },
      { clear: (id) => injectReg.clear(id) },
    ]);
    const regs = [
      await attachTruncator(ctx.tool as never, { maxLines: 2000, maxBytes: 50_000 }, join(dataDir, "tool-output")),
      await attachBashGuard(ctx.tool as never, 512_000),
      await attachRecovery(ctx.tool as never),
      injectReg,
      await attachStatus(ctx.session as never, store),
      await ctx.session.hook("context", (e: { tools: Record<string, unknown> }) => {
        removeBuiltinSkill(e);
        renameTool(e, "milestone_artifact_search", "artifact_search");
      }),
      await ctx.rpc.register(rpcDefinition() as never, rpcHandlers(store) as never),
      await ctx.tool.transform((ed) => {
        ed.remove("read");
        ed.add(makeReadTool({ imageCacheDir: join(dataDir, "images") }) as never);
        ed.remove("edit");
        ed.add(makeEditTool() as never);
        ed.remove("webfetch");
        ed.add(makeWebfetchTool() as never);
        for (const t of skillTools) ed.add(t as never);
        // host 2.4.3 以實驗旗標 todo 控制 todowrite，預設不註冊；host 有提供（todowrite / TodoWrite）時不重複註冊
        if (!ed.list().some((t) => t.name === "todowrite" || t.name === "TodoWrite")) ed.add(makeTodoTool(todosDir) as never);
      }),
      await ctx.command.transform((ed) => {
        for (const c of makeRalphCommands(continuation, reply)) ed.add(c);
      }),
    ];
    return () => {
      disposeContinuation();
      disposeUpdateCheck();
      disposeNotifications();
      disposeSessionCleanup();
      disposeWriteGuard();
      regs.forEach((r) => r.dispose());
    };
  },
});
