import { useEffect, useState } from 'react';
import { musicLibrary, musicTags, playback } from '../adapters/native';
import { displayTitle } from '../domain/library';
import type {
  AudioAccess, NativeTrackRecord, PlaybackSnapshot, QueueEntry, WriteOperation,
} from '../domain/types';
import { observePlayback } from '../services/snapshots';
import { describeError } from './describeError';
import { EditorPanel } from './EditorPanel';
import { PlayerPanel } from './PlayerPanel';

const toEntry = (track: NativeTrackRecord): QueueEntry => ({
  entryId: crypto.randomUUID(),
  // Provisional identity until the catalog assigns track IDs (M1).
  trackId: `${track.source.volumeName}:${track.source.mediaId}`,
  source: track.source,
  title: displayTitle(track),
  artist: track.artist ?? '',
  album: track.album ?? '',
  artworkUri: null,
  artworkVersion: track.artworkVersion,
  durationMs: track.durationMs,
});

/** M0 proof screen: exercises each native gate with plain controls. */
export function Diagnostics({ onBack }: { onBack: () => void }) {
  const [bridge, setBridge] = useState('checking…');
  const [access, setAccess] = useState<AudioAccess['state'] | 'unknown'>('unknown');
  const [tracks, setTracks] = useState<NativeTrackRecord[]>([]);
  const [next, setNext] = useState<{ enumerationId: string; cursor: string } | null>(null);
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null);
  const [editing, setEditing] = useState<NativeTrackRecord | null>(null);
  const [recoverable, setRecoverable] = useState<WriteOperation[]>([]);
  const [error, setError] = useState('');

  const run = (action: () => Promise<unknown>) => {
    setError('');
    action().catch((failure) => setError(describeError(failure)));
  };

  useEffect(() => {
    run(async () => {
      const pong = await musicLibrary.ping();
      setBridge(`${pong.value}, API ${pong.apiLevel}`);
      setAccess((await musicLibrary.getAudioAccess()).state);
      setRecoverable((await musicTags.listRecoverableWrites()).operations);
    });
    return observePlayback(playback, setSnapshot, (failure) => setError(describeError(failure)));
  }, []);

  async function scan(continuation: typeof next) {
    const state = (await musicLibrary.requestAudioAccess()).state;
    setAccess(state);
    if (state !== 'granted') return;
    const page = continuation
      ? await musicLibrary.nextEnumerationPage(continuation)
      : await musicLibrary.beginEnumeration({ pageSize: 50 });
    setTracks((existing) => (continuation ? [...existing, ...page.tracks] : page.tracks));
    setNext(page.nextCursor ? { enumerationId: page.enumerationId, cursor: page.nextCursor } : null);
  }

  function playFrom(index: number) {
    const entries = tracks.map(toEntry);
    run(() => playback.setQueue({ entries, startEntryId: entries[index]!.entryId, play: true }));
  }

  function add(track: NativeTrackRecord, afterCurrent: boolean) {
    run(async () => {
      const live = await playback.getSnapshot();
      await playback.insertEntries({
        entries: [toEntry(track)],
        afterEntryId: afterCurrent ? live.currentEntryId : null,
        expectedQueueRevision: live.queueRevision,
      });
    });
  }

  return (
    <div className="diag mx-auto flex max-w-2xl flex-col gap-4 p-4">
      <header>
        <button onClick={onBack}>Back</button>
        <h1 className="text-2xl font-bold">CEA Music Player</h1>
        <p className="text-outline">M0 diagnostics · bridge {bridge} · audio access {access}</p>
      </header>
      {error && <p role="alert" className="text-error">{error}</p>}
      {recoverable.length > 0 && (
        <section aria-label="Unfinished writes">
          <h2 className="font-bold text-error">Unfinished file writes</h2>
          {recoverable.map((op) => <p key={op.operationId}>{op.phase}: {op.source.uri}. The backup is kept.</p>)}
        </section>
      )}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => run(() => scan(null))}>Scan music</button>
        {access === 'settingsRequired' && (
          <button onClick={() => run(() => musicLibrary.openAppSettings())}>Open settings</button>
        )}
      </div>
      {snapshot && <PlayerPanel snapshot={snapshot} run={run} />}
      {editing && (
        <EditorPanel
          key={editing.source.uri} track={editing} snapshot={snapshot} onClose={() => setEditing(null)}
        />
      )}
      <ul className="flex flex-col gap-2">
        {tracks.map((track, index) => (
          <li key={track.source.uri} className="rounded-2xl bg-surface-container p-3">
            <p className="truncate font-medium">{displayTitle(track)}</p>
            <p className="truncate text-outline">{track.artist ?? 'Unknown artist'}</p>
            <div className="flex flex-wrap gap-2 pt-2">
              <button onClick={() => playFrom(index)}>Play from here</button>
              <button onClick={() => add(track, true)}>Play next</button>
              <button onClick={() => add(track, false)}>Add to queue</button>
              <button onClick={() => setEditing(track)}>Edit</button>
            </div>
          </li>
        ))}
      </ul>
      {next && <button onClick={() => run(() => scan(next))}>Load more</button>}
    </div>
  );
}
