// src/toast-queue.ts — server → TUI 的 toast 佇列檔（<專案>/.omo-v2/toasts.json）：server 插件沒有 toast API，改原子寫入帶到期時間的佇列，由 TUI 輪詢讀取後以 ctx.ui.toast.show 顯示（對應原版 ctx.client.tui.showToast）
// 索引：L8-L19 QueuedToast / L21-L26 常數與 isQueuedToast / L27-L36 readToasts / L38-L50 writeToasts / L51-L55 queueToasts / L56-L62 cancelToasts / L63-L75 countdownToasts
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { COUNTDOWN_SECONDS, TOAST_DURATION_MS } from "./continuation/constants";

export type QueuedToast = {
  id: string;
  sessionID?: string;
  /** 顯示時間（epoch ms）。 */
  at: number;
  /** 可被讀到的期間；必須大於 TUI 輪詢間隔（1000ms），到期前至少被讀到一次。 */
  ttlMs: number;
  title: string;
  message: string;
  variant: "info" | "success" | "warning" | "error";
  duration: number;
};

const MAX_QUEUED_TOASTS = 20;
const TOAST_TTL_MS = 2500;
const isQueuedToast = (value: unknown): value is QueuedToast =>
  !!value && typeof value === "object" && typeof (value as QueuedToast).id === "string";

/** 未過期的 toast；檔案不存在或損壞視為空佇列。 */
export function readToasts(file: string, now: number): QueuedToast[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((t): t is QueuedToast => isQueuedToast(t) && t.at + t.ttlMs >= now);
}

function writeToasts(file: string, list: QueuedToast[]): QueuedToast[] {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(list));
    renameSync(tmp, file);
  } finally {
    rmSync(tmp, { force: true });
  }
  return list;
}

/** 既有的未過期項目 + 新項目，只保留最後 MAX_QUEUED_TOASTS 筆。 */
export function queueToasts(file: string, toasts: QueuedToast[], now: number): QueuedToast[] {
  return writeToasts(file, [...readToasts(file, now), ...toasts].slice(-MAX_QUEUED_TOASTS));
}

/** 收回該 session 尚未到期的 toast；已到期的不動（原版 toast 一旦顯示即不收回）。 */
export function cancelToasts(file: string, sessionID: string, now: number): void {
  const live = readToasts(file, now);
  const kept = live.filter((t) => t.sessionID !== sessionID || t.at <= now);
  if (live.length > kept.length) writeToasts(file, kept);
}

/** 原版倒數 toast：秒數 2 立即顯示，之後每秒遞減（大於 0 才顯示）。 */
export function countdownToasts(sessionID: string, startedAt: number, incompleteCount: number): QueuedToast[] {
  const tick = (seconds: number, at: number): QueuedToast => ({
    id: randomUUID(),
    sessionID,
    at,
    ttlMs: TOAST_TTL_MS,
    title: "Todo Continuation",
    message: `Resuming in ${seconds}s... (${incompleteCount} tasks remaining)`,
    variant: "warning",
    duration: TOAST_DURATION_MS,
  });
  return Array.from({ length: COUNTDOWN_SECONDS }, (_, i) => tick(COUNTDOWN_SECONDS - i, startedAt + i * 1000));
}
