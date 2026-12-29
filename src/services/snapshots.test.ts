import { describe, expect, it, vi } from 'vitest';
import type { PlaybackSnapshot } from '../domain/types';
import type { PlaybackPort } from '../ports';
import { estimatedPosition, observePlayback, reconcile } from './snapshots';

const snap = (sessionId: string, sequence: number, extra: Partial<PlaybackSnapshot> = {}) =>
  ({ sessionId, sequence, isPlaying: true, positionMs: 1000, durationMs: 3000, ...extra }) as PlaybackSnapshot;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('snapshot reconciliation', () => {
  it('keeps the newest sequence but accepts a restarted session', () => {
    expect(reconcile(snap('a', 5), snap('a', 4)).sequence).toBe(5);
    expect(reconcile(snap('a', 5), snap('b', 0)).sessionId).toBe('b');
  });

  it('does not let a slow initial read override a newer event, and removes its listener', async () => {
    let emit!: (s: PlaybackSnapshot) => void;
    let answer!: (s: PlaybackSnapshot) => void;
    const remove = vi.fn(async () => undefined);
    const port = {
      addSnapshotListener: async (listener: typeof emit) => { emit = listener; return { remove }; },
      getSnapshot: () => new Promise<PlaybackSnapshot>((resolve) => { answer = resolve; }),
    } as unknown as PlaybackPort;
    const seen: number[] = [];
    const dispose = observePlayback(port, (s) => seen.push(s.sequence), () => undefined);
    await tick();
    emit(snap('a', 3));
    answer(snap('a', 2));
    await tick();
    expect(seen).toEqual([3]);
    dispose();
    await tick();
    expect(remove).toHaveBeenCalledOnce();
    emit(snap('a', 9));
    expect(seen).toEqual([3]);
  });

  it('never extrapolates past the duration or while paused', () => {
    expect(estimatedPosition(snap('a', 1), 0, 10_000)).toBe(3000);
    expect(estimatedPosition(snap('a', 1, { isPlaying: false }), 0, 10_000)).toBe(1000);
  });
});
