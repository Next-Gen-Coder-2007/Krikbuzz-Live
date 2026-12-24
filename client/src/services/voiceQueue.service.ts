import type { VoiceCommentaryItem } from "./instantCommentary.service.ts";

const MAX_QUEUE_SIZE = 3;
const MAX_SEEN_IDS = 300;
const HIGH_PRIORITY_INTERRUPT = 90;
const BOUNDARY_PRIORITY = 80;
const ROUTINE_PRIORITY_CEILING = 30;

export class VoiceCommentaryQueue {
  private items: VoiceCommentaryItem[] = [];
  private seenIds = new Set<string>();
  private latestMatchSequence = 0;

  setLatestSequence(seq: number): void {
    if (seq > this.latestMatchSequence) {
      this.latestMatchSequence = seq;
    }
  }

  /**
   * Intelligent automatic broadcast queue:
   * - Deduplicates repeated event IDs.
   * - Drops stale AI commentary (>2 balls behind) and expired lines automatically.
   * - Replaces older waiting routine balls whenever a newer live ball arrives so audio stays live.
   * - Interrupts routine speech immediately for wickets, match results, and boundaries.
   * - Never requires manual queue clearing.
   */
  enqueue(
    item: VoiceCommentaryItem,
    activeItem: VoiceCommentaryItem | null,
  ): { accepted: boolean; shouldInterrupt: boolean } {
    this.pruneExpired();

    if (this.seenIds.has(item.id)) {
      return { accepted: false, shouldInterrupt: false };
    }

    // Reject stale AI commentary for much earlier balls so it never sounds out of sync
    if (
      item.source === "ai" &&
      item.sequence !== null &&
      this.latestMatchSequence > 0 &&
      this.latestMatchSequence - item.sequence > 2 &&
      item.priority < HIGH_PRIORITY_INTERRUPT
    ) {
      return { accepted: false, shouldInterrupt: false };
    }

    // Reject outdated routine instant balls that are already behind the latest live ball
    if (
      item.source === "instant" &&
      item.priority <= ROUTINE_PRIORITY_CEILING &&
      item.sequence !== null &&
      this.latestMatchSequence > item.sequence
    ) {
      return { accepted: false, shouldInterrupt: false };
    }

    // Mark seen (bounded set)
    this.seenIds.add(item.id);
    if (this.seenIds.size > MAX_SEEN_IDS) {
      const oldest = this.seenIds.values().next().value;
      if (oldest !== undefined) this.seenIds.delete(oldest);
    }

    if (item.sequence !== null) {
      this.setLatestSequence(item.sequence);
    }

    // Auto-purge waiting routine balls whenever a newer event arrives so we stay right on the live ball
    if (item.priority >= BOUNDARY_PRIORITY) {
      this.items = this.items.filter((queued) => queued.priority > ROUTINE_PRIORITY_CEILING);
    } else if (item.priority <= ROUTINE_PRIORITY_CEILING) {
      // Never stack multiple routine ball lines — keep only the newest routine ball
      this.items = this.items.filter((queued) => queued.priority > ROUTINE_PRIORITY_CEILING);
    }

    // Interrupt active speech when:
    // 1. A wicket or match result arrives during lower-priority speech, OR
    // 2. A boundary (six/four) arrives while a routine dot/single/extra is speaking
    const shouldInterrupt =
      activeItem !== null &&
      ((item.priority >= HIGH_PRIORITY_INTERRUPT && item.priority > activeItem.priority) ||
        (item.priority >= BOUNDARY_PRIORITY && activeItem.priority <= ROUTINE_PRIORITY_CEILING));

    // Insert sorted by priority DESC, then newest sequence first
    this.items.push(item);
    this.items.sort((a, b) => {
      if (b.priority !== a.priority) return b.priority - a.priority;
      return (b.sequence ?? 0) - (a.sequence ?? 0) || b.createdAt - a.createdAt;
    });

    // Enforce tight cap automatically by dropping the lowest-priority oldest item
    while (this.items.length > MAX_QUEUE_SIZE) {
      this.items.pop();
    }

    return { accepted: true, shouldInterrupt };
  }

  dequeueNext(): VoiceCommentaryItem | null {
    this.pruneExpired();
    return this.items.shift() ?? null;
  }

  pruneExpired(): void {
    const now = Date.now();
    this.items = this.items.filter((item) => now - item.createdAt <= item.ttlMs);
  }

  clear(): void {
    this.items = [];
  }

  resetMatch(): void {
    this.items = [];
    this.seenIds.clear();
    this.latestMatchSequence = 0;
  }

  get length(): number {
    this.pruneExpired();
    return this.items.length;
  }
}
