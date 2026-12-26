// s12ryt-oh-my-opencodev2 入口（omo 功能的 V2 移植）
// L39 plugin id 常數
// L41-L136 createPlugin(options)：可注入 sleep 供測試；L138 匯出預設 plugin
// L44-L56 setup：資料目錄與 flags 持久化、續作狀態、skill 掃描；L57-L58 reply（指令回覆）與 L59-L60 inject（外掛自己的提示，帶 INTERNAL_PROMPT_METADATA）；L61-L98 各機制接線：A 寫入保護、C 桌面通知（hasPendingWork = 有未完成 todo）、
//                ralph loop（狀態檔 + idle / 事件 + toast 佇列）、B todo 續作（experimental.idle + 2 秒倒數 + user prompt，受 todoNudge 開關；狀態機見 src/continuation/）、F 相依套件更新檢查、E1 read 注入、R9 session.deleted 統一清理、
// L99-L124 註冊：A2–A7 工具治理 hook、狀態列、D context hook 刪除內建 skill 工具 + G milestone_artifact_search 改名 artifact_search、rpc status、覆蓋 read/edit/webfetch、註冊 skill 三工具、
//                host 未提供 todo 工具時自帶 TodoWrite（與 host 不同名，不喚醒內建 Todo 側欄）、內建指令 /stop-continuation /ralph-loop /cancel-ralph；L125-L133 cleanup
import { Plugin } from "@opencode/plugin";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { attachTodoContinuation } from "./continuation/attach";
import type { Sleep } from "./continuation/countdown";
import { INTERNAL_PROMPT_METADATA } from "./continuation/prompt";
import { createContinuationStates } from "./continuation/state";
import { createFlagStore } from "./flags";
import { cancelToasts, countdownToasts, queueToasts } from "./toast-queue";
import { attachBashGuard } from "./hooks/bash-guard";
import { attachRecovery } from "./hooks/recovery";
import { attachTruncator } from "./hooks/truncate";
import { attachWriteGuard } from "./hooks/write-guard";
import { makeWebfetchTool } from "./hooks/webfetch";
import { attachInjectors } from "./inject";
import { makeLoopCommands } from "./commands/loop-commands";
import { attachRalphLoop } from "./ralph/attach";
import { createRalphLoop } from "./ralph/loop";
import { attachNotifications } from "./notify";
import { makeSkillTools, removeBuiltinSkill, scanSkills } from "./skill-tools";
import { renameTool } from "./rename-tools";
import { attachSessionCleanup } from "./session-cleanup";
import { attachStatus, rpcDefinition, rpcHandlers } from "./status";
import type { CommandInvocation } from "./types";
import { makeEditTool } from "./tools/edit";
import { makeReadTool } from "./tools/read";
import { loadTodos, makeTodoTool, removeTodos } from "./tools/todo";
import { attachUpdateCheck } from "./update-check";

export const ID = "s12ryt-oh-my-opencodev2";

export function createPlugin(options: { sleep?: Sleep } = {}) {
  return Plugin.define({
    id: ID,
    async setup(ctx) {
      const dataDir = join(ctx.location.directory, ".omo-v2");
      const store = createFlagStore(join(dataDir, "flags.json"));
      const continuation = createContinuationStates();
      const todosDir = join(dataDir, "todos");
      const toastsFile = join(dataDir, "toasts.json");
      const skills = scanSkills([
        join(ctx.location.directory, ".opencode", "skills"),
        join(homedir(), ".claude", "skills"),
        join(homedir(), ".agents", "skills"),
        join(homedir(), ".config", "opencode", "skills"),
      ].filter(existsSync));
      const skillTools = makeSkillTools(skills, (sessionID, text) => ctx.session.synthetic({ sessionID, text }));
      const reply = (sessionID: string, text: string, delivery: CommandInvocation["delivery"]) =>
        ctx.session.prompt({ sessionID, text, delivery: delivery as never }).then(() => undefined);
      const inject = (sessionID: string, text: string) =>
        ctx.session.prompt({ sessionID, text, metadata: INTERNAL_PROMPT_METADATA }).then(() => undefined);
      const disposeWriteGuard = await attachWriteGuard(ctx.tool as never);
      const disposeNotifications = await attachNotifications(ctx.event as never, ctx.session as never, {
        tool: ctx.tool as never,
        hasPendingWork: async (sessionID) => continuation.hasIncompleteTodos(sessionID),
      });
      const ralph = createRalphLoop({
        file: join(dataDir, "ralph-loop.local.md"),
        inject,
        createSession: async (parentID, title) => (await ctx.session.create({ parentID, title })).id,
        toast: (t) => void queueToasts(toastsFile, [{ ...t, id: randomUUID(), at: Date.now(), ttlMs: 2500 }], Date.now()),
      });
      const disposeRalph = await attachRalphLoop({ session: ctx.session as never, event: ctx.event as never, loop: ralph });
      const disposeContinuation = await attachTodoContinuation({
        session: ctx.session as never,
        tool: ctx.tool as never,
        event: ctx.event as never,
        states: continuation,
        loadTodos: async (id) =>
          store.get("todoNudge") ? ((await loadTodos(todosDir, id)) ?? continuation.get(id).todos) : undefined,
        inject,
        sleep: options.sleep,
        toasts: {
          countdown: (sessionID, startedAt, incompleteCount) => void queueToasts(toastsFile, countdownToasts(sessionID, startedAt, incompleteCount), Date.now()),
          cancel: (sessionID) => cancelToasts(toastsFile, sessionID, Date.now()),
        },
      });
      const disposeUpdateCheck = attachUpdateCheck({
        event: ctx.event as never,
        pluginList: () => ctx.plugin.list().then((r) => r.data),
        notify: (sessionID, text) => ctx.session.synthetic({ sessionID, text, resume: false }),
      });
      const injectReg = await attachInjectors(ctx.tool as never, store, { rootDir: ctx.location.directory });
      const disposeSessionCleanup = attachSessionCleanup(ctx.event as never, [
        { clear: (id) => continuation.remove(id) },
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
          for (const c of makeLoopCommands({ states: continuation, ralph, reply })) ed.add(c);
        }),
      ];
      return async () => {
        await disposeRalph.dispose();
        await disposeContinuation.dispose();
        disposeUpdateCheck();
        disposeNotifications();
        disposeSessionCleanup();
        disposeWriteGuard();
        regs.forEach((r) => r.dispose());
      };
    },
  });
}

export default createPlugin();
