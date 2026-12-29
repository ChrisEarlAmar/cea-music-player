import { normalizeKey } from './library';
import type { QueueEntry, SourceLocator } from './types';

export interface Track {
  trackId: string;
  source: SourceLocator;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  albumKey: string;
  genre: string;
  trackNumber: number | null;
  discNumber: number | null;
  durationMs: number | null;
  artworkVersion: string;
  available: boolean;
}

export interface Album { key: string; title: string; artist: string; tracks: Track[] }
export interface Artist { key: string; name: string; tracks: Track[]; albumCount: number }

export type SortKey = 'title' | 'artist' | 'album' | 'duration';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const compare = (a: string, b: string) => collator.compare(a, b);

export function sortTracks(tracks: Track[], key: SortKey): Track[] {
  return [...tracks].sort((a, b) =>
    (key === 'duration' ? (a.durationMs ?? 0) - (b.durationMs ?? 0) : compare(a[key], b[key]))
    || compare(a.title, b.title) || compare(a.trackId, b.trackId));
}

const albumOrder = (a: Track, b: Track) =>
  (a.discNumber ?? 1) - (b.discNumber ?? 1)
  || (a.trackNumber ?? Number.MAX_SAFE_INTEGER) - (b.trackNumber ?? Number.MAX_SAFE_INTEGER)
  || compare(a.title, b.title);

export function groupAlbums(tracks: Track[]): Album[] {
  const groups = new Map<string, Track[]>();
  for (const track of tracks) {
    const group = groups.get(track.albumKey);
    if (group) group.push(track);
    else groups.set(track.albumKey, [track]);
  }
  return [...groups].map(([key, members]) => {
    members.sort(albumOrder);
    const first = members[0]!;
    return {
      key,
      title: first.album || first.title,
      artist: first.albumArtist || first.artist || 'Unknown artist',
      tracks: members,
    };
  }).sort((a, b) => compare(a.title, b.title) || compare(a.key, b.key));
}

export function groupArtists(tracks: Track[]): Artist[] {
  const groups = new Map<string, Track[]>();
  for (const track of tracks) {
    const key = normalizeKey(track.artist);
    const group = groups.get(key);
    if (group) group.push(track);
    else groups.set(key, [track]);
  }
  return [...groups].map(([key, members]) => ({
    key,
    name: members[0]!.artist || 'Unknown artist',
    tracks: sortTracks(members, 'title'),
    albumCount: new Set(members.map((track) => track.albumKey)).size,
  })).sort((a, b) => compare(a.name, b.name));
}

export function matches(track: Track, text: string): boolean {
  const needle = normalizeKey(text);
  return [track.title, track.artist, track.album].some((value) => normalizeKey(value).includes(needle));
}

export const QUEUE_LIMIT = 1000;

/** The native queue is bounded, so a long list is cut to a window holding the chosen track. */
export function queueWindow<T>(items: T[], start: number, limit = QUEUE_LIMIT): { items: T[]; start: number } {
  if (items.length <= limit) return { items, start };
  const from = Math.min(start, items.length - limit);
  return { items: items.slice(from, from + limit), start: start - from };
}

export const toEntry = (track: Track): QueueEntry => ({
  entryId: crypto.randomUUID(),
  trackId: track.trackId,
  source: track.source,
  title: track.title,
  artist: track.artist,
  album: track.album,
  artworkUri: null,
  artworkVersion: track.artworkVersion,
  durationMs: track.durationMs,
});

export function clock(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '–:––';
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export const songCount = (count: number) => `${count} ${count === 1 ? 'song' : 'songs'}`;
