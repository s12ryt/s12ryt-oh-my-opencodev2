// constants.ts — todo 自動續作（原版 todo-continuation-enforcer）常數
// 索引：L5-L10 續作節流 / L11-L17 倒數與視窗 / L18-L21 狀態 TTL / L22-L31 偵測用集合

/** 續作冷卻、停滯與連續失敗上限（毫秒）。 */
export const CONTINUATION_COOLDOWN_MS = 5_000;
export const MAX_STAGNATION_COUNT = 3;
export const MAX_CONSECUTIVE_FAILURES = 5;
export const FAILURE_RESET_WINDOW_MS = 5 * 60 * 1000;

/** 倒數 toast、寬限、abort 視窗與 compaction guard。 */
export const COUNTDOWN_SECONDS = 2;
export const TOAST_DURATION_MS = 900;
export const COUNTDOWN_GRACE_PERIOD_MS = 500;
export const ABORT_WINDOW_MS = 3_000;
export const COMPACTION_GUARD_MS = 60_000;

/** session 狀態的存活與清理間隔（毫秒）。 */
export const SESSION_STATE_TTL_MS = 10 * 60 * 1000;
export const SESSION_STATE_PRUNE_INTERVAL_MS = 2 * 60 * 1000;

/** 未回答就不續作的提問工具，以及 token 上限錯誤的辨識依據。 */
export const QUESTION_TOOL_NAMES = new Set(["question", "ask_user_question", "askuserquestion"]);
export const TOKEN_LIMIT_FALLBACK_PATTERNS = [
  "prompt is too long",
  "is too long",
  "context_length_exceeded",
  "token limit",
  "context length",
  "too many tokens",
];
export const TOKEN_LIMIT_ERROR_NAMES = new Set(["contextlengtherror", "context_length_exceeded"]);
