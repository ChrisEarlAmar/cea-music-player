export type SqlValue = string | number | null;

/** The slice of SQLite the repositories need. The Android adapter is chosen with M1-01. */
export interface SqlDatabase {
  execute(sql: string, params?: SqlValue[]): Promise<void>;
  query<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
}

export async function transaction<T>(db: SqlDatabase, work: () => Promise<T>): Promise<T> {
  await db.execute('BEGIN IMMEDIATE');
  try {
    const result = await work();
    await db.execute('COMMIT');
    return result;
  } catch (error) {
    await db.execute('ROLLBACK');
    throw error;
  }
}
