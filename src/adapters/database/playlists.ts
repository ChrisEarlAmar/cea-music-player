import { transaction, type SqlDatabase } from './database';

export interface PlaylistEntry { entry_id: string; track_id: string; position: number; availability: string }

function validName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 200) throw new Error('VALIDATION_FAILED');
  return trimmed;
}

export async function createPlaylist(db: SqlDatabase, name: string): Promise<string> {
  const id = crypto.randomUUID();
  await db.execute('INSERT INTO playlists VALUES (?,?,?,?)', [id, validName(name), Date.now(), Date.now()]);
  return id;
}

export async function renamePlaylist(db: SqlDatabase, id: string, name: string): Promise<void> {
  await db.execute('UPDATE playlists SET name=?, updated_at=? WHERE playlist_id=?', [validName(name), Date.now(), id]);
}

export async function deletePlaylist(db: SqlDatabase, id: string): Promise<void> {
  await db.execute('DELETE FROM playlists WHERE playlist_id=?', [id]);
}

export function playlistEntries(db: SqlDatabase, playlistId: string): Promise<PlaylistEntry[]> {
  return db.query<PlaylistEntry>(
    `SELECT e.entry_id, e.track_id, e.position, t.availability
     FROM playlist_entries e JOIN tracks t ON t.track_id = e.track_id
     WHERE e.playlist_id=? ORDER BY e.position`,
    [playlistId],
  );
}

/** Rewrites contiguous positions inside the caller's transaction. */
async function renumber(db: SqlDatabase, entryIds: string[]): Promise<void> {
  for (const [position, entryId] of entryIds.entries()) {
    await db.execute('UPDATE playlist_entries SET position=? WHERE entry_id=?', [position, entryId]);
  }
}

/** The same track may be added more than once. */
export async function addToPlaylist(db: SqlDatabase, playlistId: string, trackId: string): Promise<string> {
  const entryId = crypto.randomUUID();
  await db.execute(
    `INSERT INTO playlist_entries
     SELECT ?, ?, ?, COALESCE(MAX(position) + 1, 0) FROM playlist_entries WHERE playlist_id=?`,
    [entryId, playlistId, trackId, playlistId],
  );
  return entryId;
}

export async function removeFromPlaylist(db: SqlDatabase, playlistId: string, entryId: string): Promise<void> {
  await transaction(db, async () => {
    await db.execute('DELETE FROM playlist_entries WHERE playlist_id=? AND entry_id=?', [playlistId, entryId]);
    await renumber(db, (await playlistEntries(db, playlistId)).map((entry) => entry.entry_id));
  });
}

/** `beforeEntryId === null` moves to the end. */
export async function moveInPlaylist(
  db: SqlDatabase, playlistId: string, entryId: string, beforeEntryId: string | null,
): Promise<void> {
  if (entryId === beforeEntryId) return;
  await transaction(db, async () => {
    const ids = (await playlistEntries(db, playlistId)).map((entry) => entry.entry_id);
    if (!ids.includes(entryId) || (beforeEntryId !== null && !ids.includes(beforeEntryId))) {
      throw new Error('PLAYLIST_ENTRY_NOT_FOUND');
    }
    const rest = ids.filter((id) => id !== entryId);
    rest.splice(beforeEntryId === null ? rest.length : rest.indexOf(beforeEntryId), 0, entryId);
    await renumber(db, rest);
  });
}

export async function setFavorite(db: SqlDatabase, trackId: string, favorite: boolean): Promise<void> {
  await db.execute(
    favorite
      ? 'INSERT OR IGNORE INTO favorites VALUES (?, ?)'
      : 'DELETE FROM favorites WHERE track_id=? AND ? IS NOT NULL',
    [trackId, Date.now()],
  );
}
