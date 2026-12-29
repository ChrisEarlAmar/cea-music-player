import { transaction, type SqlDatabase } from '../adapters/database/database';
import { finishScan, importPage } from '../adapters/database/library';
import { migrate } from '../adapters/database/migrations';
import * as lists from '../adapters/database/playlists';
import type { Track } from '../domain/catalog';
import { albumKey, displayTitle, normalizeKey } from '../domain/library';
import type { MetadataDocument } from '../domain/types';
import type { MusicLibraryPort } from '../ports';

export interface Playlist { id: string; name: string; entries: Array<{ entryId: string; trackId: string }> }
export interface CatalogData { tracks: Track[]; favorites: string[]; playlists: Playlist[] }

interface Row {
  track_id: string; volume_name: string; media_id: string; uri: string; display_name: string;
  title: string | null; artist: string | null; album: string | null; album_artist: string | null;
  genre: string | null; track_number: number | null; disc_number: number | null;
  duration_ms: number | null; album_key: string; artwork_version: string; availability: string;
}

const toTrack = (row: Row): Track => ({
  trackId: row.track_id,
  source: { kind: 'mediaStore', uri: row.uri, volumeName: row.volume_name, mediaId: row.media_id },
  title: displayTitle({ title: row.title, displayName: row.display_name }),
  artist: row.artist ?? '',
  album: row.album ?? '',
  albumArtist: row.album_artist ?? '',
  albumKey: row.album_key,
  genre: row.genre ?? '',
  trackNumber: row.track_number,
  discNumber: row.disc_number,
  durationMs: row.duration_ms,
  artworkVersion: row.artwork_version,
  available: row.availability === 'available',
});

/**
 * The single owner of the app database. Every operation is queued, so a
 * transaction can never interleave with another caller's statements.
 */
export function createCatalog(db: SqlDatabase, library: MusicLibraryPort) {
  let tail: Promise<unknown> = Promise.resolve();
  const locked = <T>(work: () => Promise<T>): Promise<T> => {
    const result = tail.then(work);
    tail = result.catch(() => undefined);
    return result;
  };
  const ready = locked(() => migrate(db));
  const run = async <T>(work: () => Promise<T>) => {
    await ready;
    return locked(work);
  };

  const load = () => run<CatalogData>(async () => {
    const rows = await db.query<Row>(`SELECT * FROM tracks ORDER BY title_key, track_id`);
    const favorites = await db.query<{ track_id: string }>('SELECT track_id FROM favorites ORDER BY created_at');
    const names = await db.query<{ playlist_id: string; name: string }>(
      'SELECT playlist_id, name FROM playlists ORDER BY created_at',
    );
    const playlists: Playlist[] = [];
    for (const { playlist_id, name } of names) {
      const entries = await lists.playlistEntries(db, playlist_id);
      playlists.push({
        id: playlist_id, name,
        entries: entries.map((entry) => ({ entryId: entry.entry_id, trackId: entry.track_id })),
      });
    }
    return { tracks: rows.map(toTrack), favorites: favorites.map((row) => row.track_id), playlists };
  });

  /** Imports page by page; tracks are only marked missing after a complete enumeration. */
  async function scan(onProgress: (found: number) => void): Promise<void> {
    const scanScope = { runId: crypto.randomUUID(), providerVersions: {} };
    let page = await library.beginEnumeration({ pageSize: 200 });
    let found = 0;
    for (;;) {
      const current = page;
      await run(() => importPage(db, scanScope, current.tracks));
      found += current.tracks.length;
      onProgress(found);
      if (!current.nextCursor) break;
      page = await library.nextEnumerationPage({
        enumerationId: current.enumerationId, cursor: current.nextCursor,
      });
    }
    if (page.complete) await run(() => finishScan(db, scanScope, page.completedVolumes));
  }

  /** After a verified write: the file, not the media index, is the source of truth. */
  const applyMetadata = (track: Track, doc: MetadataDocument) => run(() => transaction(db, async () => {
    const f = doc.fields;
    const title = f.title ?? track.title;
    await db.execute(
      `UPDATE tracks SET title=?, artist=?, album=?, album_artist=?, genre=?, year_text=?, track_number=?,
         disc_number=?, title_key=?, artist_key=?, album_key=?, artwork_version=?, source_revision=?
       WHERE track_id=?`,
      [
        f.title, f.artist, f.album, f.albumArtist, f.genre, f.yearText, f.trackNumber, f.discNumber,
        normalizeKey(title), normalizeKey(f.artist ?? ''),
        albumKey({ album: f.album, albumArtist: f.albumArtist, artist: f.artist, source: track.source }),
        doc.sourceRevision, doc.sourceRevision, track.trackId,
      ],
    );
  }));

  return {
    load,
    scan,
    applyMetadata,
    setFavorite: (trackId: string, on: boolean) => run(() => lists.setFavorite(db, trackId, on)),
    createPlaylist: (name: string) => run(() => lists.createPlaylist(db, name)),
    renamePlaylist: (id: string, name: string) => run(() => lists.renamePlaylist(db, id, name)),
    deletePlaylist: (id: string) => run(() => lists.deletePlaylist(db, id)),
    addToPlaylist: (id: string, trackIds: string[]) => run(async () => {
      for (const trackId of trackIds) await lists.addToPlaylist(db, id, trackId);
    }),
    removeFromPlaylist: (id: string, entryId: string) => run(() => lists.removeFromPlaylist(db, id, entryId)),
    moveInPlaylist: (id: string, entryId: string, before: string | null) =>
      run(() => lists.moveInPlaylist(db, id, entryId, before)),
  };
}

export type CatalogService = ReturnType<typeof createCatalog>;
