// C 組通知（omo session-notification / background-notification 精簡版）
// L14-L29 常數
// L31-L34 型別
// L36 detectPlatform / L39 escapePsSingleQuoted
// L43-L57 buildWindowsToastScript
// L60 lastNonEmptyLine / L63 collapseWhitespace / L66 buildReadyNotification
// L76 defaultRun / L77 sendDesktopNotification
// L92 createIdleNotificationScheduler
// L154 getSessionID / L158 createNotificationHandler
// L195 formatBackgroundNotification / L198 createPendingNotifications / L212 attachNotifications
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const TITLE = "OpenCode";
export const READY_MESSAGE = "Agent is ready for input";
export const QUESTION_MESSAGE = "Agent is asking a question";
export const PERMISSION_MESSAGE = "Agent needs permission to continue";
export const IDLE_CONFIRMATION_DELAY_MS = 1500;
export const ACTIVITY_GRACE_MS = 100;
const QUESTION_TOOLS = new Set(["question", "ask_user_question", "askuserquestion"]);
const PERMISSION_EVENTS = new Set(["permission.ask", "permission.asked", "permission.updated", "permission.requested"]);
const PERMISSION_HINT = /\b(permission|approve|approval|allow|deny|consent)\b/i;
const ACTIVITY_EVENTS = new Set(["session.created", "message.updated", "message.part.updated", "message.part.delta", "tool.execute.before", "tool.execute.after"]);
const BACKGROUND_STATUS: Record<string, string> = {
  "session.shell.ended": "succeeded",
  "session.execution.succeeded": "succeeded",
  "session.execution.failed": "failed",
  "session.execution.interrupted": "interrupted",
};

export type Notification = { sessionID: string; title: string; message: string };
export type Send = (n: Notification) => Promise<void> | void;
export type Run = (cmd: string, args: string[]) => Promise<unknown>;
type Event = { type: string; properties?: any };

export function detectPlatform(p = process.platform) {
  return p === "darwin" || p === "linux" || p === "win32" ? p : "unsupported";
}
export function escapePsSingleQuoted(s: string) {
  return s.replace(/'/g, "''");
}

export function buildWindowsToastScript(title: string, message: string) {
  const t = escapePsSingleQuoted(collapseWhitespace(title));
  const m = escapePsSingleQuoted(collapseWhitespace(message));
  return [
    "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null",
    "$Template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)",
    "$RawXml = [xml] $Template.GetXml()",
    `($RawXml.toast.visual.binding.text | Where-Object {$_.id -eq '1'}).AppendChild($RawXml.CreateTextNode('${t}')) | Out-Null`,
    `($RawXml.toast.visual.binding.text | Where-Object {$_.id -eq '2'}).AppendChild($RawXml.CreateTextNode('${m}')) | Out-Null`,
    "$SerializedXml = New-Object Windows.Data.Xml.Dom.XmlDocument",
    "$SerializedXml.LoadXml($RawXml.OuterXml)",
    "$Toast = [Windows.UI.Notifications.ToastNotification]::new($SerializedXml)",
    "$Notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('OpenCode')",
    "$Notifier.Show($Toast)",
  ].join("; ");
}

export function lastNonEmptyLine(s: string) {
  return s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).at(-1) ?? "";
}
export function collapseWhitespace(s: string) {
  return s.replace(/\s+/g, " ").trim();
}
export function buildReadyNotification(i: {
  baseTitle: string; baseMessage: string; sessionTitle?: string; lastUserText?: string; lastAssistantText?: string;
}): Omit<Notification, "sessionID"> {
  const lines = [i.baseMessage];
  if (i.lastUserText) lines.push(`User: ${collapseWhitespace(i.lastUserText)}`);
  const assistant = i.lastAssistantText ? lastNonEmptyLine(i.lastAssistantText) : "";
  if (assistant) lines.push(`Assistant: ${assistant}`);
  return { title: i.sessionTitle ? `${i.baseTitle} · ${i.sessionTitle}` : i.baseTitle, message: lines.join("\n") };
}

const defaultRun: Run = (cmd, args) => promisify(execFile)(cmd, args, { windowsHide: true }) as Promise<unknown>;
export async function sendDesktopNotification(o: {
  platform: string; title: string; message: string; run?: Run; powershellPath?: string;
}): Promise<boolean> {
  const run = o.run ?? defaultRun;
  try {
    if (o.platform === "win32") await run(o.powershellPath ?? "powershell", ["-Command", buildWindowsToastScript(o.title, o.message)]);
    else if (o.platform === "darwin") await run("osascript", ["-e", `display notification "${o.message}" with title "${o.title}"`]);
    else if (o.platform === "linux") await run("notify-send", [o.title, o.message]);
    else return false;
    return true;
  } catch {
    return false;
  }
}

export function createIdleNotificationScheduler(o: {
  send: Send; delay?: number; grace?: number; hasPendingWork?: (sessionID: string) => Promise<boolean>;
}) {
  const delay = o.delay ?? IDLE_CONFIRMATION_DELAY_MS;
  const grace = o.grace ?? ACTIVITY_GRACE_MS;
  const notified = new Set<string>();
  const timers = new Map<string, Timer>();
  const versions = new Map<string, number>();
  const scheduledAt = new Map<string, number>();
  const notes = new Map<string, Omit<Notification, "sessionID">>();
  const executing = new Set<string>();
  const activitySinceIdle = new Set<string>();
  const clear = (id: string) => {
    const t = timers.get(id);
    if (t) clearTimeout(t);
    timers.delete(id);
    scheduledAt.delete(id);
  };
  const execute = async (id: string, version: number) => {
    if (executing.has(id) || versions.get(id) !== version || activitySinceIdle.has(id) || notified.has(id)) return;
    executing.add(id);
    try {
      if (o.hasPendingWork && (await o.hasPendingWork(id)) && versions.get(id) === version) return;
      notified.add(id);
      await o.send({ sessionID: id, title: TITLE, message: READY_MESSAGE, ...notes.get(id) });
      notes.delete(id);
    } finally {
      executing.delete(id);
      clear(id);
      if (activitySinceIdle.has(id)) notified.delete(id);
    }
  };
  return {
    scheduleIdleNotification(id: string, note?: Omit<Notification, "sessionID">) {
      if (notified.has(id) || timers.has(id) || executing.has(id)) return;
      activitySinceIdle.delete(id);
      if (note) notes.set(id, note);
      const version = (versions.get(id) ?? 0) + 1;
      versions.set(id, version);
      scheduledAt.set(id, Date.now());
      timers.set(id, setTimeout(() => { timers.delete(id); void execute(id, version); }, delay));
    },
    markSessionActivity(id: string) {
      const at = scheduledAt.get(id);
      if (at !== undefined && Date.now() - at <= grace) return;
      if (timers.has(id)) {
        clear(id);
        versions.set(id, (versions.get(id) ?? 0) + 1);
        activitySinceIdle.add(id);
      }
      if (!executing.has(id)) notified.delete(id);
    },
    deleteSession(id: string) {
      clear(id);
      notified.delete(id);
      versions.delete(id);
      activitySinceIdle.delete(id);
      executing.delete(id);
    },
  };
}

export function getSessionID(p: any): string | undefined {
  return p?.sessionID ?? p?.sessionId ?? p?.info?.sessionID ?? p?.info?.sessionId ?? p?.part?.sessionID ?? p?.part?.sessionId;
}

export function createNotificationHandler(o: {
  scheduler: ReturnType<typeof createIdleNotificationScheduler>;
  send: Send;
  shouldNotify?: (sessionID: string) => boolean;
  describe?: (sessionID: string) => Promise<Record<string, string>>;
}) {
  const notifyNow = (sessionID: string, message: string) => o.send({ sessionID, title: TITLE, message });
  return async (e: Event) => {
    const p = e.properties ?? {};
    const id = getSessionID(p);
    if (e.type === "session.deleted") {
      if (id) o.scheduler.deleteSession(id);
      return;
    }
    if (!id || (o.shouldNotify && !o.shouldNotify(id))) return;
    if (e.type === "session.idle") {
      const info = o.describe ? await o.describe(id) : {};
      const ready = buildReadyNotification({ baseTitle: TITLE, baseMessage: READY_MESSAGE, ...info });
      await o.scheduler.scheduleIdleNotification(id, ready);
      return;
    }
    if (PERMISSION_EVENTS.has(e.type)) {
      await notifyNow(id, PERMISSION_MESSAGE);
      return;
    }
    if (e.type === "tool.execute.before") {
      if (QUESTION_TOOLS.has(p.tool ?? p.name)) {
        const q: string = p.args?.questions?.[0]?.question ?? "";
        await notifyNow(id, PERMISSION_HINT.test(q) ? PERMISSION_MESSAGE : QUESTION_MESSAGE);
      }
      o.scheduler.markSessionActivity(id);
      return;
    }
    if (ACTIVITY_EVENTS.has(e.type)) o.scheduler.markSessionActivity(id);
  };
}

export function formatBackgroundNotification(i: { kind: string; status: string; sessionID: string }) {
  return `[background] ${i.kind} ${i.status} in session ${i.sessionID}`;
}
export function createPendingNotifications() {
  const pending = new Map<string, string[]>();
  return {
    queue(id: string, text: string) {
      pending.set(id, [...(pending.get(id) ?? []), text]);
    },
    take(id: string) {
      const t = pending.get(id);
      pending.delete(id);
      return t?.join("\n\n");
    },
  };
}

export function attachNotifications(
  eventDomain: { subscribe(opts?: unknown): AsyncIterable<Event> },
  session: { synthetic(input: { sessionID: string; text: string; resume?: boolean }): Promise<unknown> },
  o: { run?: Run; platform?: string; delay?: number; grace?: number; signal?: AbortSignal;
       hasPendingWork?: (sessionID: string) => Promise<boolean>; shouldNotify?: (sessionID: string) => boolean } = {},
) {
  const controller = new AbortController();
  const platform = o.platform ?? detectPlatform();
  const send: Send = async (n) => {
    await sendDesktopNotification({ platform, ...n, run: o.run });
  };
  const scheduler = createIdleNotificationScheduler({ send, delay: o.delay, grace: o.grace, hasPendingWork: o.hasPendingWork });
  const handler = createNotificationHandler({ scheduler, send, shouldNotify: o.shouldNotify });
  const pending = createPendingNotifications();
  void (async () => {
    for await (const e of eventDomain.subscribe({ signal: o.signal ?? controller.signal })) {
      await handler(e);
      const status = BACKGROUND_STATUS[e.type];
      if (!status) continue;
      const p = e.properties ?? {};
      const sessionID = getSessionID(p) ?? "";
      const kind: string = p.kind ?? (e.type.startsWith("session.shell") ? "shell" : "execution");
      const text = formatBackgroundNotification({ kind, status, sessionID });
      await send({ sessionID, title: TITLE, message: text });
      if (p.parentID) {
        pending.queue(p.parentID, text);
        await session.synthetic({ sessionID: p.parentID, text, resume: false });
      }
    }
  })();
  return () => controller.abort();
}
