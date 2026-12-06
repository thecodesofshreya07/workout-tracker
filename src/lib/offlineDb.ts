import * as SQLite from 'expo-sqlite';
import { supabase } from './supabase';

let dbInstance: SQLite.SQLiteDatabase | null = null;

function getDb(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync('workout_tracker.db');
    dbInstance.execSync(`
      CREATE TABLE IF NOT EXISTS cache_kv (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name TEXT NOT NULL,
        action TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }
  return dbInstance;
}

export function setCache<T>(key: string, data: T): void {
  try {
    const db = getDb();
    db.runSync(
      'INSERT OR REPLACE INTO cache_kv (key, value, updated_at) VALUES (?, ?, ?)',
      [key, JSON.stringify(data), new Date().toISOString()]
    );
  } catch {
    // Ignore cache write errors
  }
}

export function getCache<T>(key: string): T | null {
  try {
    const db = getDb();
    const row = db.getFirstSync<{ value: string }>(
      'SELECT value FROM cache_kv WHERE key = ?',
      [key]
    );
    if (!row) return null;
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export function enqueueSync(
  tableName: string,
  action: 'insert' | 'upsert',
  payload: Record<string, unknown>
): void {
  const db = getDb();
  db.runSync(
    'INSERT INTO sync_queue (table_name, action, payload, created_at) VALUES (?, ?, ?, ?)',
    [tableName, action, JSON.stringify(payload), new Date().toISOString()]
  );
}

export async function flushSyncQueue(): Promise<number> {
  const db = getDb();
  const rows = db.getAllSync<{
    id: number;
    table_name: string;
    action: string;
    payload: string;
  }>('SELECT id, table_name, action, payload FROM sync_queue ORDER BY id ASC');

  let synced = 0;
  for (const row of rows) {
    try {
      const data = JSON.parse(row.payload);
      const query =
        row.action === 'upsert'
          ? supabase.from(row.table_name).upsert(data)
          : supabase.from(row.table_name).insert(data);
      const { error } = await query;
      if (!error) {
        db.runSync('DELETE FROM sync_queue WHERE id = ?', [row.id]);
        synced += 1;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return synced;
}
