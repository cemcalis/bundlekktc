/**
 * Offline outbox for personalisation writes (follow / mute / bookmark). Ops are applied optimistically
 * in the UI; when the network is down they queue here and replay when it returns. Opposite ops on the
 * same subject cancel out so a quick follow+unfollow never hits the server.
 */
export type OutboxOp =
  | { type: "follow" | "unfollow"; kind: string; ref: string }
  | { type: "mute" | "unmute"; kind: string; ref: string }
  | { type: "bookmark" | "unbookmark"; subject: "story" | "article"; shortId: string };

const OPPOSITE: Record<OutboxOp["type"], OutboxOp["type"]> = {
  follow: "unfollow",
  unfollow: "follow",
  mute: "unmute",
  unmute: "mute",
  bookmark: "unbookmark",
  unbookmark: "bookmark",
};

export const subjectOf = (op: OutboxOp): string =>
  "shortId" in op ? `bm:${op.subject}:${op.shortId}` : `${op.type.replace(/^un/, "")}:${op.kind}:${op.ref}`;

export function enqueue(queue: readonly OutboxOp[], op: OutboxOp): OutboxOp[] {
  const key = subjectOf(op);
  const idx = queue.findIndex((q) => subjectOf(q) === key);
  if (idx >= 0) {
    const prev = queue[idx] as OutboxOp;
    const rest = queue.filter((_, i) => i !== idx);
    return prev.type === OPPOSITE[op.type] ? [...rest] : [...rest, op];
  }
  return [...queue, op];
}

/** Replays ops in order; stops at the first failure and returns what is left. */
export async function drain(
  queue: readonly OutboxOp[],
  run: (op: OutboxOp) => Promise<void>,
  isPermanent: (e: unknown) => boolean = () => false,
): Promise<OutboxOp[]> {
  const left = [...queue];
  while (left.length > 0) {
    const op = left[0] as OutboxOp;
    try {
      await run(op);
      left.shift();
    } catch (e) {
      if (isPermanent(e)) left.shift();
      else break;
    }
  }
  return left;
}
