// ralph-loop 完成承諾偵測：assistant 文字出現 <promise>PROMISE</promise> 即視為完成（原版 buildPromisePattern）。
// 索引：L3-L5 escapeRegex / L7-L9 buildPromisePattern / L11-L15 PromiseDetector / L17-L32 createPromiseDetector
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildPromisePattern(promise: string): RegExp {
  return new RegExp(`<promise>\\s*${escapeRegex(promise)}\\s*</promise>`, "i");
}

export type PromiseDetector = {
  reset: (sessionID: string) => void;
  push: (sessionID: string, delta: string, promise: string) => void;
  seen: (sessionID: string) => boolean;
};

export function createPromiseDetector(): PromiseDetector {
  const tails = new Map<string, string>();
  const seenSet = new Set<string>();
  return {
    reset: (sessionID) => {
      tails.delete(sessionID);
      seenSet.delete(sessionID);
    },
    push: (sessionID, delta, promise) => {
      const text = `${tails.get(sessionID) ?? ""}${delta}`;
      if (seenSet.has(sessionID) || buildPromisePattern(promise).test(text)) seenSet.add(sessionID);
      tails.set(sessionID, text.slice(-(promise.length + 32)));
    },
    seen: (sessionID) => seenSet.has(sessionID),
  };
}
