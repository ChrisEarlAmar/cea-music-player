import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHold, END_MARGIN_MS, HOLD_DELAY_MS, HOLD_REPEAT_MS, holdTarget, SeekClock } from './seek';
import type { PlaybackSnapshot } from './types';

const snapshot = (over: Partial<PlaybackSnapshot> = {}) => ({
  currentEntryId: 'a', positionMs: 10_000, durationMs: 200_000, isPlaying: true, state: 'ready', seekable: true, ...over,
}) as PlaybackSnapshot;

describe('SeekClock', () => {
  it('interpolates while playing and holds while paused', () => {
    const clock = new SeekClock();
    clock.sync(snapshot(), 0);
    expect(clock.position(500)).toBe(10_500);
    clock.sync(snapshot({ isPlaying: false }), 1000);
    expect(clock.position(9000)).toBe(10_000);
  });

  it('ignores a stale update after a seek, then accepts the confirmation', () => {
    const clock = new SeekClock();
    clock.sync(snapshot(), 0);
    expect(clock.seek(90_000, 100)).toBe(90_000);
    clock.sync(snapshot({ positionMs: 10_200 }), 200);
    expect(clock.position(200)).toBe(90_100);
    clock.sync(snapshot({ positionMs: 90_250 }), 350);
    expect(clock.position(350)).toBe(90_250);
    clock.sync(snapshot({ positionMs: 5000 }), 400); // no longer pending: a real jump
    expect(clock.position(400)).toBe(5000);
  });

  it('drops the pending seek when the track changes', () => {
    const clock = new SeekClock();
    clock.sync(snapshot(), 0);
    clock.seek(90_000, 100);
    clock.sync(snapshot({ currentEntryId: 'b', positionMs: 0 }), 200);
    expect(clock.position(200)).toBe(0);
  });

  it('returns to the real position when the player refuses', () => {
    const clock = new SeekClock();
    clock.sync(snapshot(), 0);
    clock.seek(90_000, 100);
    clock.reject(600);
    expect(clock.position(600)).toBe(10_600);
  });

  it('clamps to the track and reports unseekable audio', () => {
    const clock = new SeekClock();
    clock.sync(snapshot(), 0);
    expect(clock.seek(999_999, 1)).toBe(200_000);
    expect(clock.seek(-5, 2)).toBe(0);
    clock.sync(snapshot({ durationMs: null }), 3);
    expect(clock.seekable).toBe(false);
    clock.sync(snapshot({ seekable: false }), 4);
    expect(clock.seekable).toBe(false);
  });
});

describe('hold to seek', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('leaves a short tap as a click', () => {
    const tick = vi.fn(() => true);
    const hold = createHold(tick);
    hold.press();
    vi.advanceTimersByTime(HOLD_DELAY_MS - 1);
    hold.stop();
    vi.advanceTimersByTime(2000);
    expect(tick).not.toHaveBeenCalled();
    expect(hold.consumeClick()).toBe(false);
  });

  it('repeats while held, stops on release or cancel, and swallows one click', () => {
    const tick = vi.fn(() => true);
    const hold = createHold(tick);
    hold.press();
    vi.advanceTimersByTime(HOLD_DELAY_MS + 2 * HOLD_REPEAT_MS);
    hold.stop();
    hold.stop(); // lostpointercapture follows pointerup
    vi.advanceTimersByTime(5000);
    expect(tick).toHaveBeenCalledTimes(3);
    expect(hold.consumeClick()).toBe(true);
    expect(hold.consumeClick()).toBe(false);
  });

  it('never moves past either end of the track', () => {
    expect(holdTarget(1000, 200_000, -1, 0)).toBe(0);
    expect(holdTarget(197_000, 200_000, 1, 9000)).toBe(200_000 - END_MARGIN_MS);
    expect(holdTarget(199_500, 200_000, 1, 0)).toBe(199_500);
  });
});
