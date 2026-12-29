import { albumKey, displayTitle, normalizeKey } from '../../domain/library';
import type { NativeTrackRecord } from '../../domain/types';
import { transaction, type SqlDatabase } from './database';

export interface TrackRow {
  track_id: string;
  uri: string;
  title: string | null;
  display_name: string;
  artist: string | null;
  album: string | null;
  availability: string;
}

export interface ScanScope {
  runId: string;
  /** MediaStore.getVersion per volume; a change means row IDs can no longer be trusted. */
  providerVersions: Record<string, string>;
}

/** One transaction per page. Nothing is marked missing here. */
export async function importPage(db: SqlDatabase, scan: ScanScope, tracks: NativeTrackRecord[]): Promise<void> {
  await transaction(db, async () => {
    for (const track of tracks) {
      const { volumeName, mediaId, uri } = track.source;
      await db.execute(
        `INSERT INTO tracks (track_id, volume_name, media_id, provider_version, uri, source_revision,
           display_name, title, artist, album, album_artist, genre, year_text, track_number, disc_number,
           duration_ms, title_key, artist_key, album_key, artwork_version, availability, seen_run)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'available',?)
         ON CONFLICT (volume_name, media_id, provider_version) DO UPDATE SET
           uri=excluded.uri, source_revision=excluded.source_revision, display_name=excluded.display_name,
           title=excluded.title, artist=excluded.artist, album=excluded.album,
           album_artist=excluded.album_artist, genre=excluded.genre, year_text=excluded.year_text,
           track_number=excluded.track_number, disc_number=excluded.disc_number,
           duration_ms=excluded.duration_ms, title_key=excluded.title_key, artist_key=excluded.artist_key,
           album_key=excluded.album_key, artwork_version=excluded.artwork_version,
           availability='available', seen_run=excluded.seen_run`,
        [
          crypto.randomUUID(), volumeName, mediaId, scan.providerVersions[volumeName] ?? '', uri,
          track.sourceRevision, track.displayName, track.title, track.artist, track.album,
          track.albumArtist, track.genre, track.yearText, track.trackNumber, track.discNumber,
          track.durationMs, normalizeKey(displayTitle(track)), normalizeKey(track.artist ?? ''),
          albumKey(track), track.artworkVersion, scan.runId,
        ],
      );
    }
  });
}

/** Call only after a complete enumeration under unchanged access. */
export async function finishScan(db: SqlDatabase, scan: ScanScope, completedVolumes: string[]): Promise<void> {
  await transaction(db, async () => {
    for (const volume of completedVolumes) {
      await db.execute(
        `UPDATE tracks SET availability='missing' WHERE volume_name=? AND seen_run<>?`,
        [volume, scan.runId],
      );
    }
  });
}

export async function markVolumeUnavailable(db: SqlDatabase, volume: string): Promise<void> {
  await db.execute(`UPDATE tracks SET availability='volumeUnavailable' WHERE volume_name=?`, [volume]);
}

/** Literal search: %, _ and \ in the input are not wildcards. */
export function searchTracks(db: SqlDatabase, text: string, limit = 100, offset = 0): Promise<TrackRow[]> {
  const pattern = `%${normalizeKey(text).replace(/[\\%_]/g, '\\$&')}%`;
  return db.query<TrackRow>(
    `SELECT track_id, uri, title, display_name, artist, album, availability FROM tracks
     WHERE title_key LIKE ? ESCAPE '\\' OR artist_key LIKE ? ESCAPE '\\'
     ORDER BY title_key, track_id LIMIT ? OFFSET ?`,
    [pattern, pattern, limit, offset],
  );
}
