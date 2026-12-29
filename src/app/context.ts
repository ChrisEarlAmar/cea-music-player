import { createContext, useContext } from 'react';
import type { SqlDatabase } from '../adapters/database/database';
import type { Track } from '../domain/catalog';
import type { SeekClock } from '../domain/seek';
import type { PlaybackSnapshot, WriteOperation } from '../domain/types';
import type { MusicLibraryPort, MusicTagsPort, PlaybackPort } from '../ports';
import type { CatalogData, CatalogService } from '../services/catalog';

export interface Services {
  library: MusicLibraryPort;
  playback: PlaybackPort;
  tags: MusicTagsPort;
  db: SqlDatabase;
}

export type Tab = 'library' | 'favorites' | 'playlists' | 'settings';
export type Segment = 'songs' | 'albums' | 'artists';

export type Route =
  | { name: Tab }
  | { name: 'album'; key: string }
  | { name: 'artist'; key: string }
  | { name: 'playlist'; id: string }
  | { name: 'nowPlaying' }
  | { name: 'queue' }
  | { name: 'edit'; trackId: string }
  | { name: 'diagnostics' };

export type Sheet =
  | { kind: 'track'; trackId: string; playlist?: { id: string; entryId: string }; queueEntryId?: string }
  | { kind: 'addToPlaylist'; trackIds: string[] }
  | { kind: 'name'; playlistId?: string; trackIds?: string[] }
  | { kind: 'delete'; playlistId: string }
  | { kind: 'sort' };

export interface Appearance { palette: 'violet' | 'teal' | 'coral'; mode: 'system' | 'light' | 'dark' }

export interface App {
  services: Services;
  catalog: CatalogService;
  data: CatalogData;
  byId: Map<string, Track>;
  snapshot: PlaybackSnapshot | null;
  /** On-screen playback position, shared by the seek bar and hold-to-seek. */
  clock: SeekClock;
  seek: (positionMs: number) => void;
  /** Track for the current queue entry, if the catalog knows it. */
  current: Track | undefined;
  access: 'unknown' | 'granted' | 'prompt' | 'denied' | 'settingsRequired';
  scanning: number | null;
  recoverable: WriteOperation[];
  appearance: Appearance;
  setAppearance: (value: Appearance) => void;
  go: (route: Route) => void;
  back: () => void;
  openSheet: (sheet: Sheet) => void;
  /** Swaps the open sheet for another without adding a Back step. */
  replaceSheet: (sheet: Sheet) => void;
  /** Runs an action and reports a failure in the toast. */
  run: (action: () => Promise<unknown>) => void;
  notify: (message: string) => void;
  reload: () => Promise<void>;
  scan: () => Promise<void>;
  playTracks: (tracks: Track[], start: number, shuffle?: boolean) => void;
  enqueue: (tracks: Track[], next: boolean) => void;
  toggleFavorite: (trackId: string) => void;
}

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext missing');
  return app;
}
