import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { applySystemBars } from '../adapters/native/systemBars';
import { queueWindow, toEntry, type Track } from '../domain/catalog';
import { SeekClock } from '../domain/seek';
import type { PlaybackSnapshot, WriteOperation } from '../domain/types';
import { createCatalog, type CatalogData } from '../services/catalog';
import { observePlayback } from '../services/snapshots';
import { ArtworkContext, createArtworkCache } from '../ui/Cover';
import { AppContext, type App as AppApi, type Appearance, type Route, type Services, type Sheet, type Tab } from './context';
import { describeError } from './describeError';
import { Diagnostics } from './Diagnostics';
import { MiniPlayer, NavBar } from './Chrome';
import { Sheets } from './Sheets';
import { Detail } from './screens/Detail';
import { Editor } from './screens/Editor';
import { FavoritesScreen, PlaylistScreen, PlaylistsScreen } from './screens/Lists';
import { LibraryScreen } from './screens/Library';
import { NowPlaying, QueueScreen } from './screens/Player';
import { SettingsScreen } from './screens/Settings';

const tabs: Route['name'][] = ['library', 'favorites', 'playlists', 'settings'];
/** Scroll position per screen, so Back returns to the same place in a long list. */
const scrolls = new Map<string, number>();
const EMPTY: CatalogData = { tracks: [], favorites: [], playlists: [] };

interface Location { route: Route; sheet?: Sheet; depth: number }

/** The history stack is the navigation stack, so Android Back closes the topmost layer. */
function useNavigation() {
  const [location, setLocation] = useState<Location>(
    () => (history.state as Location | null) ?? { route: { name: 'library' }, depth: 0 },
  );
  const ref = useRef(location);
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      ref.current = (event.state as Location | null) ?? { route: { name: 'library' }, depth: 0 };
      setLocation(ref.current);
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);
  const set = useCallback((next: Location, mode: 'push' | 'replace') => {
    ref.current = next;
    history[mode === 'push' ? 'pushState' : 'replaceState'](next, '');
    setLocation(next);
  }, []);
  const actions = useMemo(() => ({
    go(route: Route) {
      const { depth, sheet } = ref.current;
      if (tabs.includes(route.name)) set({ route, depth }, 'replace');
      else if (sheet) set({ route, depth }, 'replace');
      else set({ route, depth: depth + 1 }, 'push');
    },
    back() {
      if (ref.current.depth > 0) history.back();
      else set({ route: { name: 'library' }, depth: 0 }, 'replace');
    },
    openSheet(sheet: Sheet) {
      const { route, depth, sheet: open } = ref.current;
      set({ route, sheet, depth: open ? depth : depth + 1 }, open ? 'replace' : 'push');
    },
    replaceSheet(sheet: Sheet) {
      set({ ...ref.current, sheet }, 'replace');
    },
  }), [set]);
  return { location, ...actions };
}

const APPEARANCE_KEY = 'appearance';

function loadAppearance(): Appearance {
  const fallback: Appearance = { palette: 'violet', mode: 'system' };
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? '{}') };
  } catch {
    return fallback;
  }
}

function useAppearance() {
  const [appearance, setAppearance] = useState(loadAppearance);
  const [theme, setTheme] = useState('');
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const root = document.documentElement;
      root.dataset.palette = appearance.palette;
      root.dataset.mode = appearance.mode === 'system' ? (dark.matches ? 'dark' : 'light') : appearance.mode;
      setTheme(`${appearance.palette}-${root.dataset.mode}`);
    };
    apply();
    try { localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance)); } catch { /* preference only */ }
    dark.addEventListener('change', apply);
    return () => dark.removeEventListener('change', apply);
  }, [appearance]);
  return [appearance, setAppearance, theme] as const;
}

export function App({ services }: { services: Services }) {
  const { location, go, back, openSheet, replaceSheet } = useNavigation();
  const [catalog] = useState(() => createCatalog(services.db, services.library));
  const [artwork] = useState(() => createArtworkCache(
    async (uri, size) => (await services.library.getArtwork({ uri, size })).dataUrl,
  ));
  const [clock] = useState(() => new SeekClock());
  const [data, setData] = useState<CatalogData>(EMPTY);
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null);
  const [access, setAccess] = useState<AppApi['access']>('unknown');
  const [scanning, setScanning] = useState<number | null>(null);
  const [recoverable, setRecoverable] = useState<WriteOperation[]>([]);
  const [message, setMessage] = useState('');
  const [appearance, setAppearance, theme] = useAppearance();
  const scanningRef = useRef(false);

  const notify = useCallback((text: string) => setMessage(text), []);
  const run = useCallback((action: () => Promise<unknown>) => {
    action().catch((failure) => setMessage(describeError(failure)));
  }, []);
  const reload = useCallback(async () => setData(await catalog.load()), [catalog]);

  const scan = useCallback(async () => {
    if (scanningRef.current) return;
    scanningRef.current = true;
    try {
      const { state } = await services.library.requestAudioAccess();
      setAccess(state);
      if (state !== 'granted') return;
      setScanning(0);
      await catalog.scan(setScanning);
      await reload();
    } finally {
      scanningRef.current = false;
      setScanning(null);
    }
  }, [catalog, reload, services]);

  useEffect(() => {
    run(async () => {
      await reload();
      const { state } = await services.library.getAudioAccess();
      setAccess(state);
      setRecoverable((await services.tags.listRecoverableWrites()).operations);
      if (state === 'granted') await scan();
    });
    return observePlayback(services.playback, (next) => {
      clock.sync(next, performance.now());
      setSnapshot(next);
    }, (failure) => setMessage(describeError(failure)));
  }, [services, reload, scan, run, clock]);

  // Coming back from system settings may have changed access.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        run(async () => setAccess((await services.library.getAudioAccess()).state));
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [services, run]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 5000);
    return () => clearTimeout(timer);
  }, [message]);

  const byId = useMemo(() => new Map(data.tracks.map((track) => [track.trackId, track])), [data.tracks]);
  const currentEntry = snapshot?.queue.find((entry) => entry.entryId === snapshot.currentEntryId);
  const current = currentEntry
    ? byId.get(currentEntry.trackId) ?? data.tracks.find((track) => track.source.uri === currentEntry.source.uri)
    : undefined;

  const playTracks = useCallback((tracks: Track[], start: number, shuffle?: boolean) => run(async () => {
    const available = tracks.filter((track) => track.available);
    const wanted = tracks[start];
    const from = shuffle
      ? Math.floor(Math.random() * available.length)
      : Math.max(0, wanted ? available.indexOf(wanted) : 0);
    if (!available.length) return notify('None of these songs are available.');
    const window = queueWindow(available, from);
    const entries = window.items.map(toEntry);
    await services.playback.setQueue({ entries, startEntryId: entries[window.start]!.entryId, play: true });
    if (shuffle !== undefined) await services.playback.setModes({ shuffleEnabled: shuffle });
  }), [run, notify, services]);

  const enqueue = useCallback((tracks: Track[], next: boolean) => run(async () => {
    const available = tracks.filter((track) => track.available);
    if (!available.length) return notify('None of these songs are available.');
    const live = await services.playback.getSnapshot();
    const entries = queueWindow(available, 0).items.map(toEntry);
    if (!live.queue.length) {
      await services.playback.setQueue({ entries, startEntryId: entries[0]!.entryId, play: false });
    } else {
      await services.playback.insertEntries({
        entries, afterEntryId: next ? live.currentEntryId : null, expectedQueueRevision: live.queueRevision,
      });
    }
    notify(next ? 'Playing next' : 'Added to queue');
  }), [run, notify, services]);

  const toggleFavorite = useCallback((trackId: string) => run(async () => {
    await catalog.setFavorite(trackId, !data.favorites.includes(trackId));
    await reload();
  }), [run, catalog, data.favorites, reload]);

  const seek = useCallback((positionMs: number) => {
    const target = clock.seek(positionMs, performance.now());
    services.playback.seekTo({ positionMs: target }).catch((failure) => {
      clock.reject(performance.now());
      setMessage(describeError(failure));
    });
  }, [clock, services]);

  const app: AppApi = {
    clock, seek,
    services, catalog, data, byId, snapshot, current, access, scanning, recoverable,
    appearance, setAppearance, go, back, openSheet, replaceSheet, run, notify, reload,
    scan: () => scan().catch((failure) => setMessage(describeError(failure))),
    playTracks, enqueue, toggleFavorite,
  };

  const { route, sheet } = location;
  const screenKey = JSON.stringify(route);
  const screen = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    screen.current!.scrollTop = scrolls.get(screenKey) ?? 0;
  }, [screenKey]);

  const fullScreen = route.name === 'nowPlaying' || route.name === 'queue' || route.name === 'edit';

  // The colour behind the navigation buttons matches whatever surface touches the bottom edge.
  const bottomSurface = sheet || (!fullScreen && route.name !== 'diagnostics') ? '--surface-container'
    : route.name === 'queue' ? '--surface-container-high' : '--surface';
  useEffect(() => {
    if (!theme) return;
    const style = getComputedStyle(document.documentElement);
    const color = (name: string) => style.getPropertyValue(name).trim();
    applySystemBars(theme.endsWith('dark'), color('--surface'), color(bottomSurface));
  }, [theme, bottomSurface]);

  return (
    <ArtworkContext.Provider value={artwork}>
      <AppContext.Provider value={app}>
        <div className="shell">
          <main key={screenKey} ref={screen} data-route={route.name} className="screen" onScroll={(event) => scrolls.set(screenKey, event.currentTarget.scrollTop)}>
            {route.name === 'library' && <LibraryScreen />}
            {route.name === 'favorites' && <FavoritesScreen />}
            {route.name === 'playlists' && <PlaylistsScreen />}
            {route.name === 'playlist' && <PlaylistScreen id={route.id} />}
            {(route.name === 'album' || route.name === 'artist') && <Detail kind={route.name} groupKey={route.key} />}
            {route.name === 'settings' && <SettingsScreen />}
            {route.name === 'nowPlaying' && <NowPlaying />}
            {route.name === 'queue' && <QueueScreen />}
            {route.name === 'edit' && <Editor key={route.trackId} trackId={route.trackId} />}
            {route.name === 'diagnostics' && <Diagnostics onBack={back} />}
          </main>
          {!fullScreen && route.name !== 'diagnostics' && (
            <footer>
              <MiniPlayer />
              <NavBar active={(tabs.includes(route.name) ? route.name
                : route.name === 'playlist' ? 'playlists' : 'library') as Tab} />
            </footer>
          )}
          <div role="status" aria-live="polite" className="toast-region">
            {message && <p className="toast">{message}</p>}
          </div>
          {sheet && <Sheets sheet={sheet} />}
        </div>
      </AppContext.Provider>
    </ArtworkContext.Provider>
  );
}
