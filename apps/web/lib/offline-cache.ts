import type { BallEvent, ScoreboardSnapshot } from '@krikbuzz/shared-types';

const DB_NAME = 'krikbuzz-offline-db';
const STORE_NAME = 'match_cache';
const DB_VERSION = 1;

export interface CachedMatchSnapshot {
  matchId: string;
  lastSeq: number;
  scoreboard: ScoreboardSnapshot;
  recentBalls: BallEvent[];
  savedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'matchId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineMatchSnapshot(data: CachedMatchSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        ...data,
        recentBalls: data.recentBalls.slice(-60),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op when storage quota or private mode blocks IndexedDB
  }
}

export async function loadOfflineMatchSnapshot(
  matchId: string,
): Promise<CachedMatchSnapshot | null> {
  try {
    const db = await openDb();
    const result = await new Promise<CachedMatchSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(matchId);
      req.onsuccess = () => resolve((req.result as CachedMatchSnapshot) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}
