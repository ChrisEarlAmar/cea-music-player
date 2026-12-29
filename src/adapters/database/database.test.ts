import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NativeTrackRecord } from '../../domain/types';
import type { SqlDatabase } from './database';
import { finishScan, importPage, markVolumeUnavailable, searchTracks } from './library';
import { migrate } from './migrations';
import {
  addToPlaylist, createPlaylist, deletePlaylist, moveInPlaylist, playlistEntries, removeFromPlaylist, setFavorite,
} from './playlists';

function open(): SqlDatabase {
  const db = new DatabaseSync(':memory:');
  return {
    execute: async (sql, params = []) => { db.prepare(sql).run(...params); },
    query: async <T>(sql: string, params: (string | number | null)[] = []) => db.prepare(sql).all(...params) as T[],
  };
}

const track = (mediaId: string, title: string, volumeName = 'v'): NativeTrackRecord => ({
  source: { kind: 'mediaStore', uri: `content://media/${volumeName}/audio/media/${mediaId}`, volumeName, mediaId },
  sourceRevision: '1', displayName: `${title}.mp3`, mimeType: 'audio/mpeg', sizeBytes: '1', title,
  artist: null, album: null, albumArtist: null, genre: null, yearText: null, trackNumber: null,
  trackTotal: null, discNumber: null, discTotal: null, durationMs: 1, artworkVersion: '1',
});
const scan = (runId: string, version = 'p1') => ({ runId, providerVersions: { v: version, sd: version } });

let db: SqlDatabase;
beforeEach(async () => {
  db = open();
  await migrate(db);
});

const all = () => searchTracks(db, '');

describe('library database', () => {
  it('migrates once and keeps data when run again', async () => {
    await importPage(db, scan('1'), [track('1', 'One')]);
    await migrate(db);
    expect(await all()).toHaveLength(1);
  });

  it('rescans without duplicates and keeps the track identity when tags change', async () => {
    await importPage(db, scan('1'), [track('1', 'One')]);
    const [before] = await all();
    await importPage(db, scan('2'), [track('1', 'Renamed')]);
    expect(await all()).toMatchObject([{ track_id: before!.track_id, title: 'Renamed' }]);
  });

  it('only marks rows missing on volumes that were fully enumerated', async () => {
    await importPage(db, scan('1'), [track('1', 'One'), track('2', 'Two'), track('3', 'Three', 'sd')]);
    await importPage(db, scan('2'), [track('1', 'One')]); // interrupted here: nothing changes
    expect((await all()).every((row) => row.availability === 'available')).toBe(true);
    await finishScan(db, scan('2'), ['v']);
    const state = Object.fromEntries((await all()).map((row) => [row.title, row.availability]));
    expect(state).toEqual({ One: 'available', Two: 'missing', Three: 'available' });
    await markVolumeUnavailable(db, 'sd');
    expect((await searchTracks(db, 'three'))[0]!.availability).toBe('volumeUnavailable');
  });

  it('does not attach old identities to reused row IDs after a provider rebuild', async () => {
    await importPage(db, scan('1'), [track('1', 'One')]);
    await importPage(db, scan('2', 'p2'), [track('1', 'Unrelated')]);
    expect(new Set((await all()).map((row) => row.track_id)).size).toBe(2);
  });

  it('treats search wildcards and quotes literally', async () => {
    await importPage(db, scan('1'), [track('1', '100% Pure'), track('2', 'snake_case'), track('3', "it's")]);
    expect((await searchTracks(db, '%')).map((r) => r.title)).toEqual(['100% Pure']);
    expect((await searchTracks(db, '_')).map((r) => r.title)).toEqual(['snake_case']);
    expect((await searchTracks(db, "'")).map((r) => r.title)).toEqual(["it's"]);
  });

  it('keeps duplicate playlist entries distinct and ordered', async () => {
    await importPage(db, scan('1'), [track('1', 'One'), track('2', 'Two')]);
    const [one, two] = await all();
    const playlist = await createPlaylist(db, ' Mix ');
    const a = await addToPlaylist(db, playlist, one!.track_id);
    const b = await addToPlaylist(db, playlist, two!.track_id);
    const c = await addToPlaylist(db, playlist, one!.track_id);
    await moveInPlaylist(db, playlist, c, a);
    expect((await playlistEntries(db, playlist)).map((e) => e.entry_id)).toEqual([c, a, b]);
    await removeFromPlaylist(db, playlist, a);
    expect((await playlistEntries(db, playlist)).map((e) => [e.entry_id, e.position])).toEqual([[c, 0], [b, 1]]);
    await setFavorite(db, one!.track_id, true);
    await setFavorite(db, one!.track_id, true);
    await setFavorite(db, one!.track_id, false);
    await deletePlaylist(db, playlist);
    expect(await playlistEntries(db, playlist)).toEqual([]);
    expect(await all()).toHaveLength(2);
  });
});
