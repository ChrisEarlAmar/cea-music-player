import { transaction, type SqlDatabase } from './database';

const migrations: string[][] = [
  [
    `CREATE TABLE tracks (
      track_id TEXT PRIMARY KEY,
      volume_name TEXT NOT NULL,
      media_id TEXT NOT NULL,
      provider_version TEXT NOT NULL,
      uri TEXT NOT NULL,
      source_revision TEXT NOT NULL,
      display_name TEXT NOT NULL,
      title TEXT, artist TEXT, album TEXT, album_artist TEXT, genre TEXT, year_text TEXT,
      track_number INTEGER, disc_number INTEGER, duration_ms INTEGER,
      title_key TEXT NOT NULL, artist_key TEXT NOT NULL, album_key TEXT NOT NULL,
      artwork_version TEXT NOT NULL,
      availability TEXT NOT NULL DEFAULT 'available'
        CHECK (availability IN ('available','missing','volumeUnavailable','permissionUnavailable')),
      seen_run TEXT NOT NULL
    )`,
    // Only one live row per provider location; retired rows keep their user data.
    `CREATE UNIQUE INDEX tracks_source ON tracks (volume_name, media_id, provider_version)`,
    `CREATE INDEX tracks_title ON tracks (title_key, track_id)`,
    `CREATE INDEX tracks_album ON tracks (album_key)`,
    `CREATE TABLE favorites (
      track_id TEXT PRIMARY KEY REFERENCES tracks(track_id),
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE playlists (
      playlist_id TEXT PRIMARY KEY, name TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE playlist_entries (
      entry_id TEXT PRIMARY KEY,
      playlist_id TEXT NOT NULL REFERENCES playlists(playlist_id) ON DELETE CASCADE,
      track_id TEXT NOT NULL REFERENCES tracks(track_id),
      position INTEGER NOT NULL
    )`,
    `CREATE INDEX playlist_order ON playlist_entries (playlist_id, position)`,
  ],
];

export async function migrate(db: SqlDatabase): Promise<void> {
  await db.execute('PRAGMA foreign_keys = ON');
  await db.execute(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)',
  );
  const [row] = await db.query<{ version: number | null }>('SELECT MAX(version) AS version FROM schema_migrations');
  const applied = row?.version ?? 0;
  if (applied > migrations.length) throw new Error('DATABASE_NEWER_THAN_APP');
  for (let version = applied + 1; version <= migrations.length; version++) {
    await transaction(db, async () => {
      for (const statement of migrations[version - 1]!) await db.execute(statement);
      await db.execute('INSERT INTO schema_migrations VALUES (?, ?)', [version, Date.now()]);
    });
  }
}
