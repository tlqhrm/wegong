import * as SQLite from 'expo-sqlite';
import { Location } from '../types';
import { DATABASE } from '../constants';

let db: SQLite.SQLiteDatabase | null = null;
let initPromise: Promise<void> | null = null;

export async function initDatabase(): Promise<void> {
  // 이미 초기화 중이면 기존 Promise 반환
  if (initPromise) {
    return initPromise;
  }

  // 이미 초기화 완료된 경우
  if (db) {
    return;
  }

  initPromise = (async () => {
    try {
      db = await SQLite.openDatabaseAsync(DATABASE.NAME);

      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS locations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          latitude REAL NOT NULL,
          longitude REAL NOT NULL,
          accuracy REAL,
          timestamp INTEGER NOT NULL,
          synced INTEGER DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_locations_synced ON locations(synced);
        CREATE INDEX IF NOT EXISTS idx_locations_timestamp ON locations(timestamp);
      `);
    } catch (error) {
      console.error('[Database] 초기화 실패:', error);
      db = null;
      initPromise = null;
      throw error;
    }
  })();

  return initPromise;
}

export async function saveLocation(location: Omit<Location, 'id' | 'synced'>): Promise<number> {
  if (!db) throw new Error('Database not initialized');

  const result = await db.runAsync(
    'INSERT INTO locations (latitude, longitude, accuracy, timestamp, synced) VALUES (?, ?, ?, ?, 0)',
    [location.latitude, location.longitude, location.accuracy, location.timestamp]
  );

  return result.lastInsertRowId;
}

export async function getUnsyncedLocations(limit = 100): Promise<Location[]> {
  if (!db) throw new Error('Database not initialized');

  const rows = await db.getAllAsync<Location>(
    'SELECT * FROM locations WHERE synced = 0 ORDER BY timestamp ASC LIMIT ?',
    [limit]
  );

  return rows.map(row => ({
    ...row,
    synced: Boolean(row.synced)
  }));
}

export async function markAsSynced(ids: number[]): Promise<void> {
  if (!db || ids.length === 0) return;

  const placeholders = ids.map(() => '?').join(',');
  await db.runAsync(
    `UPDATE locations SET synced = 1 WHERE id IN (${placeholders})`,
    ids
  );
}

export async function deleteOldSyncedLocations(olderThanMs: number = 24 * 60 * 60 * 1000): Promise<void> {
  if (!db) return;

  const cutoff = Date.now() - olderThanMs;
  await db.runAsync(
    'DELETE FROM locations WHERE synced = 1 AND timestamp < ?',
    [cutoff]
  );
}

export async function getLocationCount(): Promise<{ total: number; unsynced: number }> {
  if (!db) throw new Error('Database not initialized');

  const total = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM locations');
  const unsynced = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM locations WHERE synced = 0');

  return {
    total: total?.count ?? 0,
    unsynced: unsynced?.count ?? 0
  };
}
