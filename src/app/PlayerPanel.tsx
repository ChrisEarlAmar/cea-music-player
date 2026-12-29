import { useEffect, useState } from 'react';
import { playback } from '../adapters/native';
import type { PlaybackSnapshot, RepeatMode } from '../domain/types';
import { estimatedPosition } from '../services/snapshots';

const nextRepeat: Record<RepeatMode, RepeatMode> = { off: 'all', all: 'one', one: 'off' };
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function PlayerPanel({ snapshot, run }: {
  snapshot: PlaybackSnapshot;
  run: (action: () => Promise<unknown>) => void;
}) {
  const [now, setNow] = useState(() => performance.now());
  const [received, setReceived] = useState({ snapshot, at: now });
  if (received.snapshot !== snapshot) setReceived({ snapshot, at: now });

  useEffect(() => {
    if (!snapshot.isPlaying) return;
    const timer = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(timer);
  }, [snapshot.isPlaying]);

  const position = estimatedPosition(snapshot, received.at, now);
  const entries = new Map(snapshot.queue.map((entry) => [entry.entryId, entry]));
  const current = snapshot.currentEntryId ? entries.get(snapshot.currentEntryId) : undefined;
  const revision = snapshot.queueRevision;

  return (
    <section aria-label="Player">
      <h2 className="text-lg font-bold">{current?.title ?? 'Nothing queued'}</h2>
      <p>
        {snapshot.state} · {clock(position)} / {snapshot.durationMs === null ? '–' : clock(snapshot.durationMs)}
        {snapshot.error && <span className="text-error"> · {snapshot.error.code}: {snapshot.error.message}</span>}
      </p>
      <input
        type="range" aria-label="Seek" min={0} max={snapshot.durationMs ?? 0} value={position}
        disabled={snapshot.durationMs === null}
        onChange={(event) => run(() => playback.seekTo({ positionMs: Number(event.target.value) }))}
      />
      <div className="flex flex-wrap gap-2">
        <button onClick={() => run(() => playback.skip({ direction: 'previous' }))}>Previous</button>
        <button onClick={() => run(() => (snapshot.isPlaying ? playback.pause() : playback.play()))}>
          {snapshot.isPlaying ? 'Pause' : 'Play'}
        </button>
        <button onClick={() => run(() => playback.skip({ direction: 'next' }))}>Next</button>
        <button onClick={() => run(() => playback.setModes({ repeatMode: nextRepeat[snapshot.repeatMode] }))}>
          Repeat: {snapshot.repeatMode}
        </button>
        <button
          aria-pressed={snapshot.shuffleEnabled}
          onClick={() => run(() => playback.setModes({ shuffleEnabled: !snapshot.shuffleEnabled }))}
        >
          Shuffle: {snapshot.shuffleEnabled ? 'on' : 'off'}
        </button>
      </div>
      <ol className="flex flex-col gap-1">
        {snapshot.playbackOrder.map((id, index) => (
          <li key={id} className="flex items-center gap-2" aria-current={id === snapshot.currentEntryId}>
            <button className="flex-1 truncate text-left" onClick={() => run(() => playback.selectEntry({ entryId: id }))}>
              {id === snapshot.currentEntryId ? '▶ ' : ''}{entries.get(id)?.title}
            </button>
            <button
              aria-label="Move up" disabled={snapshot.shuffleEnabled || index === 0}
              onClick={() => run(() => playback.moveEntry({
                entryId: id, beforeEntryId: snapshot.playbackOrder[index - 1]!, expectedQueueRevision: revision,
              }))}
            >↑</button>
            <button
              aria-label="Remove from queue"
              onClick={() => run(() => playback.removeEntry({ entryId: id, expectedQueueRevision: revision }))}
            >✕</button>
          </li>
        ))}
      </ol>
      {snapshot.shuffleEnabled && <p className="text-outline">Turn shuffle off to reorder.</p>}
    </section>
  );
}
