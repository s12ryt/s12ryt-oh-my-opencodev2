// detect.ts — session 錯誤分類（V2 error 形狀：type / message / status / retryAfterMs）
// 索引：L6-L8 SessionError / L9-L14 toSessionError / L15-L23 isRetryable / L24-L30 isTokenLimitError / L31-L33 isUnrecoverableRequestError

import { TOKEN_LIMIT_FALLBACK_PATTERNS, TOKEN_LIMIT_ERROR_NAMES } from "./constants";

export type SessionError = { type: string; message: string; status?: number; retryAfterMs?: number };

/** 事件 payload 的 error 或拋出的例外統一成 SessionError。 */
export function toSessionError(error: unknown): SessionError {
  const e = (error ?? {}) as Partial<SessionError> & { name?: string };
  return { type: String(e.type ?? e.name ?? ""), message: String(e.message ?? ""), status: e.status, retryAfterMs: e.retryAfterMs };
}

/** host 會自動重試的錯誤：帶 retryAfterMs、5xx 或限流 / 逾時訊息。 */
function isRetryable(error: SessionError): boolean {
  return (
    typeof error.retryAfterMs === "number" ||
    (typeof error.status === "number" && error.status >= 500) ||
    /rate limit|overloaded|timeout/i.test(error.message)
  );
}

/** 原版 isTokenLimitError：不可重試且名稱相符，或訊息命中 fallback 字樣。 */
export function isTokenLimitError(error: SessionError): boolean {
  const named = TOKEN_LIMIT_ERROR_NAMES.has(String(error?.type ?? "").toLowerCase());
  const fallback = TOKEN_LIMIT_FALLBACK_PATTERNS.some((p) => String(error?.message ?? "").toLowerCase().includes(p));
  return (!isRetryable(error) && named) || fallback;
}

/** 原版 isUnrecoverableRequestError：400 / 422 且 host 不會重試。 */
export function isUnrecoverableRequestError(error: SessionError): boolean {
  return (error?.status === 400 || error?.status === 422) && !isRetryable(error);
}
