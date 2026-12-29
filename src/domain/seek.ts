import type { PlaybackSnapshot } from './types';

/** How long a late, out-of-date native update is ignored after a seek. */
export const SEEK_SETTLE_MS = 1500;
/** Holding Next stops this far from the end, so the hold itself never skips the track. */
export const END_MARGIN_MS = 1500;

interface Base { position: number; at: number; playing: boolean; duration: number | null }

/**
 * The position shown on screen: interpolated between native updates, and held at a
 * seek target until the player confirms it. All times are JavaScript clock values.
 */
export class SeekClock {
  entryId: string | null = null;
  seekable = false;
  private base: Base = { position: 0, at: 0, playing: false, duration: null };
  private pending: { target: number; at: number; previous: Base } | null = null;
  private readonly listeners = new Set<() => void>();

  get duration() { return this.base.duration; }
  get playing() { return this.base.playing; }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  sync(snapshot: PlaybackSnapshot, now: number): void {
    const sameEntry = snapshot.currentEntryId === this.entryId;
    this.entryId = snapshot.currentEntryId;
    // A player that is not ready yet reports "not seekable" for every file.
    this.seekable = snapshot.durationMs !== null && (snapshot.state !== 'ready' || snapshot.seekable !== false);
    let position = snapshot.positionMs;
    const pending = this.pending;
    if (pending && sameEntry && now - pending.at < SEEK_SETTLE_MS) {
      const expected = pending.target + (snapshot.isPlaying ? now - pending.at : 0);
      // Far from where the seek should have landed: sampled before the seek.
      if (Math.abs(position - expected) > SEEK_SETTLE_MS) position = this.position(now);
      else this.pending = null;
    } else {
      this.pending = null;
    }
    this.base = { position, at: now, playing: snapshot.isPlaying, duration: snapshot.durationMs };
    this.changed();
  }

  position(now: number): number {
    const { position, at, playing, duration } = this.base;
    const value = Math.max(0, position + (playing ? Math.max(0, now - at) : 0));
    return duration === null ? value : Math.min(value, duration);
  }

  /** Shows the target at once. Returns the clamped value to send to the player. */
  seek(target: number, now: number): number {
    const position = Math.round(Math.max(0, Math.min(target, this.base.duration ?? target)));
    const previous = this.pending?.previous ?? { ...this.base, position: this.position(now), at: now };
    this.base = { ...this.base, position, at: now };
    this.pending = { target: position, at: now, previous };
    this.changed();
    return position;
  }

  /** The player refused the seek: go back to where playback really is. */
  reject(now: number): void {
    if (!this.pending) return;
    const { previous } = this.pending;
    this.pending = null;
    const elapsed = previous.playing ? now - previous.at : 0;
    this.base = { ...previous, position: previous.position + elapsed, at: now };
    this.changed();
  }

  private changed() {
    this.listeners.forEach((listener) => listener());
  }
}

export const HOLD_DELAY_MS = 450;
export const HOLD_REPEAT_MS = 300;

/** Seek distance per repeat: gentle at first, faster for a sustained hold. */
export const holdStep = (heldMs: number) => (heldMs < 2000 ? 3000 : heldMs < 5000 ? 6000 : 12000);

/** Where one repeat of a hold should land. */
export function holdTarget(position: number, duration: number, direction: 1 | -1, heldMs: number): number {
  const next = position + direction * holdStep(heldMs);
  if (direction < 0) return Math.max(0, next);
  return Math.max(position, Math.min(next, Math.max(0, duration - END_MARGIN_MS)));
}

/**
 * Long-press recogniser. `release` and `cancel` both stop the repeats;
 * `consumeClick` says whether the click that follows a long press must be ignored.
 */
export function createHold(tick: (heldMs: number) => boolean) {
  let delay: ReturnType<typeof setTimeout> | undefined;
  let repeat: ReturnType<typeof setInterval> | undefined;
  let held = false;
  const stop = () => {
    clearTimeout(delay);
    clearInterval(repeat);
    delay = repeat = undefined;
  };
  return {
    press() {
      stop();
      held = false;
      delay = setTimeout(() => {
        held = true;
        let elapsed = 0;
        if (!tick(elapsed)) return;
        repeat = setInterval(() => {
          elapsed += HOLD_REPEAT_MS;
          if (!tick(elapsed)) clearInterval(repeat);
        }, HOLD_REPEAT_MS);
      }, HOLD_DELAY_MS);
    },
    stop,
    consumeClick() {
      const was = held;
      held = false;
      return was;
    },
  };
}
