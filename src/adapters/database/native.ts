import { registerPlugin } from '@capacitor/core';
import type { SqlDatabase, SqlValue } from './database';

interface AppDataPlugin {
  execute(options: { sql: string; params: SqlValue[] }): Promise<void>;
  query(options: { sql: string; params: SqlValue[] }): Promise<{ rows: unknown[] }>;
}

const appData = registerPlugin<AppDataPlugin>('AppData');

/** App-private SQLite through the Kotlin AppData plugin. */
export const nativeDatabase: SqlDatabase = {
  execute: (sql, params = []) => appData.execute({ sql, params }),
  query: async <T>(sql: string, params: SqlValue[] = []) => (await appData.query({ sql, params })).rows as T[],
};
