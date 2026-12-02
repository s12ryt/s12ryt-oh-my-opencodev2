// C 組通知（omo session-notification / background-notification 精簡版）
// L10-L14 imports / sleep
// L16-L38 detectPlatform
// L41 escapePsSingleQuoted / L50 buildWindowsToastScript
// L60 buildReadyNotification / lastNonEmptyLine
// L74 sendDesktopNotification
// L99 createIdleNotificationScheduler
// L143 createNotificationHandler
// L183 formatBackgroundNotification / createPendingNotifications / attachNotifications
// L83-L96 attachNotifications
import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PERMISSION_MESSAGE,
  QUESTION_MESSAGE,
  READY_MESSAGE,
  attachNotifications,
  buildReadyNotification,
  buildWindowsToastScript,
  createIdleNotificationScheduler,
  createNotificationHandler,
  createPendingNotifications,
  detectPlatform,
  escapePsSingleQuoted,
  formatBackgroundNotification,
  lastNonEmptyLine,
  sendDesktopNotification,
} from "./notify";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Sent = { sessionID: string; title: string; message: string };
const collector = () => {
  const sent: Sent[] = [];
  return { sent, send: async (s: Sent) => { sent.push(s); } };
};
type RunCall = { cmd: string; args: string[] };
const fakeRun = (result: unknown = {}) => {
  const calls: RunCall[] = [];
  return { calls, run: async (cmd: string, args: string[]) => { calls.push({ cmd, args }); if (result instanceof Error) throw result; return result; } };
};

describe("detectPlatform", () => {
  test("passes through darwin / linux / win32, others unsupported", () => {
    expect(detectPlatform("darwin")).toBe("darwin");
    expect(detectPlatform("linux")).toBe("linux");
    expect(detectPlatform("win32")).toBe("win32");
    expect(detectPlatform("freebsd")).toBe("unsupported");
  });
});

describe("windows toast script", () => {
  test("escapes single quotes and builds a single-line WinRT toast script", () => {
    expect(escapePsSingleQuoted("it's")).toBe("it''s");
    const script = buildWindowsToastScript("Title's", "Line1\nLine2");
    expect(script).toContain("CreateToastNotifier('OpenCode')");
    expect(script).toContain("Title''s");
    expect(script.includes("\n")).toBe(false);
  });
});

describe("buildReadyNotification", () => {
  test("joins session title and the last user / assistant text", () => {
    expect(buildReadyNotification({
      baseTitle: "OpenCode", baseMessage: READY_MESSAGE, sessionTitle: "Fix bug",
      lastUserText: "  please\n  fix   it ", lastAssistantText: "working\n\ndone  ",
    })).toEqual({ title: "OpenCode · Fix bug", message: "Agent is ready for input\nUser: please fix it\nAssistant: done" });
    expect(lastNonEmptyLine("a\n \nb")).toBe("b");
  });
  test("falls back to the base title and message", () => {
    expect(buildReadyNotification({ baseTitle: "OpenCode", baseMessage: READY_MESSAGE }))
      .toEqual({ title: "OpenCode", message: "Agent is ready for input" });
  });
});

describe("sendDesktopNotification", () => {
  test("win32 runs powershell with the toast script", async () => {
    const { calls, run } = fakeRun();
    const ok = await sendDesktopNotification({ platform: "win32", title: "T", message: "M", run, powershellPath: "pwsh" });
    expect(ok).toBe(true);
    expect(calls[0].cmd).toBe("pwsh");
    expect(calls[0].args[0]).toBe("-Command");
    expect(calls[0].args[1]).toBe(buildWindowsToastScript("T", "M"));
  });
  test("darwin and linux use osascript / notify-send", async () => {
    const mac = fakeRun();
    await sendDesktopNotification({ platform: "darwin", title: "T", message: "M", run: mac.run });
    expect(mac.calls[0]).toEqual({ cmd: "osascript", args: ["-e", 'display notification "M" with title "T"'] });
    const linux = fakeRun();
    await sendDesktopNotification({ platform: "linux", title: "T", message: "M", run: linux.run });
    expect(linux.calls[0]).toEqual({ cmd: "notify-send", args: ["T", "M"] });
  });
  test("unsupported platforms and failures never throw", async () => {
    const { calls, run } = fakeRun();
    expect(await sendDesktopNotification({ platform: "unsupported", title: "T", message: "M", run })).toBe(false);
    expect(calls).toHaveLength(0);
    expect(await sendDesktopNotification({ platform: "win32", title: "T", message: "M", run: fakeRun(new Error("boom")).run })).toBe(false);
  });
});

describe("createIdleNotificationScheduler", () => {
  const setup = (hasPendingWork?: (id: string) => Promise<boolean>) => {
    const c = collector();
    const scheduler = createIdleNotificationScheduler({ send: c.send, delay: 20, grace: 5, hasPendingWork });
    return { ...c, scheduler };
  };
  test("sends once after the confirmation delay", async () => {
    const { scheduler, sent } = setup();
    scheduler.scheduleIdleNotification("s1");
    scheduler.scheduleIdleNotification("s1");
    await sleep(45);
    expect(sent).toHaveLength(1);
    scheduler.scheduleIdleNotification("s1");
    await sleep(45);
    expect(sent).toHaveLength(1);
  });
  test("activity inside the grace window is ignored, later activity cancels", async () => {
    const a = setup();
    a.scheduler.scheduleIdleNotification("s1");
    a.scheduler.markSessionActivity("s1");
    await sleep(45);
    expect(a.sent).toHaveLength(1);
    const b = setup();
    b.scheduler.scheduleIdleNotification("s1");
    await sleep(15);
    b.scheduler.markSessionActivity("s1");
    await sleep(45);
    expect(b.sent).toHaveLength(0);
  });
  test("deleteSession allows a fresh notification and pending work suppresses it", async () => {
    const { scheduler, sent } = setup();
    scheduler.scheduleIdleNotification("s1");
    await sleep(45);
    scheduler.deleteSession("s1");
    scheduler.scheduleIdleNotification("s1");
    await sleep(45);
    expect(sent).toHaveLength(2);
    const busy = setup(async () => true);
    busy.scheduler.scheduleIdleNotification("s1");
    await sleep(45);
    expect(busy.sent).toHaveLength(0);
  });
});

describe("createNotificationHandler", () => {
  const setup = (opts: { shouldNotify?: (id: string) => boolean; describe?: (id: string) => Promise<Record<string, string>> } = {}) => {
    const c = collector();
    const scheduler = createIdleNotificationScheduler({ send: c.send, delay: 20, grace: 5 });
    const handler = createNotificationHandler({ scheduler, send: c.send, ...opts });
    return { ...c, handler };
  };
  test("idle schedules the ready notification, later activity cancels it", async () => {
    const { handler, sent } = setup({ describe: async () => ({ sessionTitle: "Fix bug" }) });
    await handler({ type: "session.idle", data: { sessionID: "s1" } });
    await handler({ type: "session.execution.started", data: { sessionID: "s1" } });
    await sleep(45);
    expect(sent).toHaveLength(1);
    expect(sent[0].title).toBe("OpenCode · Fix bug");
    expect(sent[0].message).toBe(READY_MESSAGE);
    const b = setup();
    await b.handler({ type: "session.idle", data: { sessionID: "s1" } });
    await sleep(15);
    await b.handler({ type: "session.step.started", data: { sessionID: "s1" } });
    await sleep(45);
    expect(b.sent).toHaveLength(0);
  });
  test("question tool calls and ask permissions notify immediately, other calls only mark activity", async () => {
    const { handler, sent } = setup();
    await handler({ type: "session.tool.called", data: { sessionID: "s1", tool: "ask_user_question", input: { questions: [{ question: "Which color?" }] } } });
    await handler({ type: "session.tool.called", data: { sessionID: "s1", tool: "question", input: { questions: [{ question: "Approve this permission?" }] } } });
    await handler({ type: "session.permissions", data: { sessionID: "s1", permissions: [{ action: "bash", resource: "*", effect: "ask" }] } });
    await handler({ type: "session.permissions", data: { sessionID: "s1", permissions: [{ action: "edit", resource: "*", effect: "allow" }] } });
    await handler({ type: "session.tool.called", data: { sessionID: "s1", tool: "bash", input: { command: "ls" } } });
    expect(sent.map((s) => s.message)).toEqual([QUESTION_MESSAGE, PERMISSION_MESSAGE, PERMISSION_MESSAGE]);
  });
  test("session.deleted resets the scheduler and shouldNotify can silence a session", async () => {
    const { handler, sent } = setup({ shouldNotify: (id) => id !== "sub1" });
    await handler({ type: "session.deleted", data: { sessionID: "s1" } });
    await handler({ type: "session.idle", data: { sessionID: "sub1" } });
    await handler({ type: "session.idle", data: { sessionID: "s1" } });
    await sleep(45);
    expect(sent.map((s) => s.sessionID)).toEqual(["s1"]);
  });
});

describe("background notifications", () => {
  test("formats and queues per parent session", () => {
    expect(formatBackgroundNotification({ kind: "shell", status: "succeeded", sessionID: "c1" }))
      .toBe("[background] shell succeeded in session c1");
    const pending = createPendingNotifications();
    pending.queue("p1", "first");
    pending.queue("p1", "second");
    expect(pending.take("p1")).toBe("first\n\nsecond");
    expect(pending.take("p1")).toBeUndefined();
  });
  test("attachNotifications notifies the desktop for background work and wakes the parent with resume false", async () => {
    const { calls, run } = fakeRun();
    const synthetic: unknown[] = [];
    const events = [
      { type: "session.created", data: { sessionID: "c1", parentID: "p1" } },
      { type: "session.created", data: { sessionID: "c2", parentID: "p1" } },
      { type: "session.shell.ended", data: { sessionID: "c1", shell: { status: "exited" } } },
      { type: "session.execution.failed", data: { sessionID: "c2" } },
      { type: "session.execution.succeeded", data: { sessionID: "p1" } },
      { type: "session.idle", data: { sessionID: "p1" } },
    ];
    const cleanup = attachNotifications(
      { subscribe: () => (async function* () { for (const e of events) yield e; })() },
      { synthetic: async (input: unknown) => { synthetic.push(input); } },
      { run, platform: "win32", delay: 20, grace: 5 },
    );
    await sleep(60);
    expect(calls).toHaveLength(3);
    expect(synthetic).toEqual([
      { sessionID: "p1", text: "[background] shell exited in session c1", resume: false },
      { sessionID: "p1", text: "[background] execution failed in session c2", resume: false },
    ]);
    cleanup();
  });
  test("two plugin instances sharing a claim directory send one toast per notification", async () => {
    const a = fakeRun();
    const b = fakeRun();
    const claimDir = join(mkdtempSync(join(tmpdir(), "omo-notify-")), "claims");
    const events = [{ type: "session.idle", data: { sessionID: "s1" } }];
    const subscribe = () => (async function* () { for (const e of events) yield e; })();
    const session = { synthetic: async () => {} };
    const cleanupA = attachNotifications({ subscribe }, session, { run: a.run, platform: "win32", delay: 10, grace: 5, claimDir });
    const cleanupB = attachNotifications({ subscribe }, session, { run: b.run, platform: "win32", delay: 10, grace: 5, claimDir });
    await sleep(60);
    expect(a.calls.length + b.calls.length).toBe(1);
    cleanupA();
    cleanupB();
  });
});
