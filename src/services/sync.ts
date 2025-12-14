import { getUnsyncedLocations, markAsSynced, deleteOldSyncedLocations } from './database';
import { API, LOCATION } from '../constants';

let isSyncing = false;

export async function syncLocations(): Promise<{ synced: number; failed: number }> {
  if (isSyncing) {
    console.log('[Sync] Already syncing');
    return { synced: 0, failed: 0 };
  }

  isSyncing = true;
  let totalSynced = 0;
  let totalFailed = 0;

  try {
    const unsyncedLocations = await getUnsyncedLocations(LOCATION.BATCH_SYNC_LIMIT);

    if (unsyncedLocations.length === 0) {
      console.log('[Sync] No locations to sync');
      return { synced: 0, failed: 0 };
    }

    console.log(`[Sync] Syncing ${unsyncedLocations.length} locations`);

    const response = await fetch(`${API.API_URL}/api/locations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        locations: unsyncedLocations.map(loc => ({
          latitude: loc.latitude,
          longitude: loc.longitude,
          accuracy: loc.accuracy,
          timestamp: loc.timestamp
        }))
      })
    });

    if (response.ok) {
      const ids = unsyncedLocations.map(loc => loc.id!).filter(Boolean);
      await markAsSynced(ids);
      totalSynced = ids.length;
      console.log(`[Sync] Successfully synced ${totalSynced} locations`);
    } else {
      totalFailed = unsyncedLocations.length;
      console.error('[Sync] Failed to sync:', response.status);
    }
  } catch (error) {
    console.error('[Sync] Error:', error);
    totalFailed = LOCATION.BATCH_SYNC_LIMIT;
  } finally {
    isSyncing = false;
  }

  return { synced: totalSynced, failed: totalFailed };
}

export async function cleanupOldData(): Promise<void> {
  try {
    await deleteOldSyncedLocations();
    console.log('[Sync] Cleaned up old synced locations');
  } catch (error) {
    console.error('[Sync] Cleanup error:', error);
  }
}

export function isSyncInProgress(): boolean {
  return isSyncing;
}
