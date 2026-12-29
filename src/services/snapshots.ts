import type { PlaybackSnapshot } from '../domain/types';
import type { PlaybackPort } from '../ports';

/** Newest sequence wins within a session; a new session always replaces the old one. */
export function reconcile(
  current: PlaybackSnapshot | null,
  incoming: PlaybackSnapshot,
): PlaybackSnapshot {
  if (!current || current.sessionId !== incoming.sessionId) return incoming;
  return incoming.sequence > current.sequence ? incoming : current;
}

/**
 * Registers the listener before reading the snapshot so no transition is missed.
 * Returns a disposer that is safe to call before setup finishes (React Strict Mode).
 */
export function observePlayback(
  port: PlaybackPort,
  onSnapshot: (snapshot: PlaybackSnapshot) => void,
  onError: (error: unknown) => void,
): () => void {
  let disposed = false;
  let latest: PlaybackSnapshot | null = null;
  const retired = new Set<string>();
  const accept = (snapshot: PlaybackSnapshot) => {
    // A late reply from a replaced service session must not win.
    if (disposed || retired.has(snapshot.sessionId)) return;
    if (latest && latest.sessionId !== snapshot.sessionId) retired.add(latest.sessionId);
    const next = reconcile(latest, snapshot);
    if (next !== latest) {
      latest = next;
      onSnapshot(next);
    }
  };
  const handle = port.addSnapshotListener(accept);
  handle.then(() => port.getSnapshot()).then(accept).catch(onError);
  // Events can be missed while the app is in the background.
  const resync = () => {
    if (document.visibilityState === 'visible') port.getSnapshot().then(accept).catch(onError);
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resync);
  return () => {
    disposed = true;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', resync);
    handle.then((listener) => listener.remove()).catch(() => undefined);
  };
}

/** Visual progress only. `receivedAt` and `now` are both JavaScript clock values. */
export function estimatedPosition(snapshot: PlaybackSnapshot, receivedAt: number, now: number): number {
  const elapsed = snapshot.isPlaying ? Math.max(0, now - receivedAt) : 0;
  const position = snapshot.positionMs + elapsed;
  return snapshot.durationMs === null ? position : Math.min(position, snapshot.durationMs);
}
