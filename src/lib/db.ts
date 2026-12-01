import type { Playlist, Track } from '../types';

const DB_NAME = 'muse-library';
const DB_VERSION = 1;
const STORE_TRACKS = 'tracks';
const STORE_AUDIO = 'audio';
const STORE_COVERS = 'covers';
const STORE_PLAYLISTS = 'playlists';

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TRACKS)) db.createObjectStore(STORE_TRACKS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_AUDIO)) db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_COVERS)) db.createObjectStore(STORE_COVERS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(STORE_PLAYLISTS)) db.createObjectStore(STORE_PLAYLISTS, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const request = run(transaction.objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }),
  );
}

function getAll<T>(store: string): Promise<T[]> {
  return tx<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
}

/* ------------------------------- tracks -------------------------------- */

export async function getTracks(ownerId: string): Promise<Track[]> {
  const all = await getAll<Track>(STORE_TRACKS);
  return all.filter((t) => t.ownerId === ownerId).sort((a, b) => b.addedAt - a.addedAt);
}

export function putTrack(track: Track): Promise<IDBValidKey> {
  return tx(STORE_TRACKS, 'readwrite', (s) => s.put(track));
}

export async function deleteTrack(id: string): Promise<void> {
  await tx(STORE_TRACKS, 'readwrite', (s) => s.delete(id));
  await deleteAudio(id);
}

/* -------------------------------- audio -------------------------------- */

export function putAudio(id: string, blob: Blob): Promise<IDBValidKey> {
  return tx(STORE_AUDIO, 'readwrite', (s) => s.put({ id, blob }));
}

export async function getAudio(id: string): Promise<Blob | undefined> {
  const rec = await tx<{ id: string; blob: Blob } | undefined>(STORE_AUDIO, 'readonly', (s) => s.get(id));
  return rec?.blob;
}

export function deleteAudio(id: string): Promise<undefined> {
  return tx(STORE_AUDIO, 'readwrite', (s) => s.delete(id)) as Promise<undefined>;
}

/* -------------------------------- covers ------------------------------- */

export function putCover(id: string, blob: Blob): Promise<IDBValidKey> {
  return tx(STORE_COVERS, 'readwrite', (s) => s.put({ id, blob }));
}

export async function getCover(id: string): Promise<Blob | undefined> {
  const rec = await tx<{ id: string; blob: Blob } | undefined>(STORE_COVERS, 'readonly', (s) => s.get(id));
  return rec?.blob;
}

export function deleteCover(id: string): Promise<undefined> {
  return tx(STORE_COVERS, 'readwrite', (s) => s.delete(id)) as Promise<undefined>;
}

/* ------------------------------ playlists ------------------------------ */

export async function getPlaylists(ownerId: string): Promise<Playlist[]> {
  const all = await getAll<Playlist>(STORE_PLAYLISTS);
  return all.filter((p) => p.ownerId === ownerId).sort((a, b) => a.createdAt - b.createdAt);
}

export function putPlaylist(playlist: Playlist): Promise<IDBValidKey> {
  return tx(STORE_PLAYLISTS, 'readwrite', (s) => s.put(playlist));
}

export async function deletePlaylist(id: string): Promise<void> {
  await tx(STORE_PLAYLISTS, 'readwrite', (s) => s.delete(id));
}

/* ------------------------------- cleanup ------------------------------- */

export async function clearUserData(ownerId: string): Promise<void> {
  const [tracks, playlists] = await Promise.all([getTracks(ownerId), getPlaylists(ownerId)]);
  await Promise.all(tracks.map((t) => deleteTrack(t.id)));
  await Promise.all(playlists.map((p) => deletePlaylist(p.id)));
  const covers = await getAll<{ id: string }>(STORE_COVERS);
  await Promise.all(
    covers
      .filter((c) => tracks.some((t) => t.coverId === c.id) || playlists.some((p) => p.coverId === c.id))
      .map((c) => deleteCover(c.id)),
  );
}
