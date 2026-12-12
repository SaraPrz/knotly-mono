// IndexedDB persistence with an in-memory fallback (e.g. sandboxed iframes).
import type { AppSettings, Project, SavedImage } from './types';

// Independent database: both editions share a GitHub Pages origin.
const DB = 'mono-knotly';
const VER = 1;
type Store = 'projects' | 'images' | 'kv';

let dbp: Promise<IDBDatabase | null> | null = null;
const mem: Record<Store, Map<string, any>> = { projects: new Map(), images: new Map(), kv: new Map() };

function open(): Promise<IDBDatabase | null> {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      if (!('indexedDB' in globalThis)) return res(null);
      const req = indexedDB.open(DB, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('images')) db.createObjectStore('images', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
      req.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
  return dbp;
}

function tx<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((res, rej) => {
        if (!db) return rej(new Error('nodb'));
        const t = db.transaction(store, mode);
        const r = fn(t.objectStore(store));
        let value: T;
        r.onsuccess = () => { value=r.result; };
        t.oncomplete=()=>res(value);
        t.onabort=()=>rej(t.error??new Error('transaction aborted'));
        t.onerror=()=>rej(t.error??r.error);
        r.onerror = () => rej(r.error);
      }),
  );
}

export async function isPersistent(): Promise<boolean> {
  return !!(await open());
}

export async function listProjects(): Promise<Project[]> {
  try {
    return await tx<Project[]>('projects', 'readonly', (s) => s.getAll() as IDBRequest<Project[]>);
  } catch {
    return [...mem.projects.values()];
  }
}
export async function saveProject(p: Project): Promise<void> {
  try {
    await tx('projects', 'readwrite', (s) => s.put(p));
  } catch {
    mem.projects.set(p.id, structuredClone(p));
  }
}
export async function deleteProject(id: string): Promise<void> {
  try {
    await tx('projects', 'readwrite', (s) => s.delete(id));
  } catch {
    mem.projects.delete(id);
  }
}
export async function listImages(): Promise<SavedImage[]> {
  try {
    return await tx<SavedImage[]>('images', 'readonly', (s) => s.getAll() as IDBRequest<SavedImage[]>);
  } catch {
    return [...mem.images.values()];
  }
}
export async function getImage(id: string): Promise<SavedImage | undefined> {
  try {
    return await tx<SavedImage>('images', 'readonly', (s) => s.get(id) as IDBRequest<SavedImage>);
  } catch {
    return mem.images.get(id);
  }
}
export async function saveImage(img: SavedImage): Promise<void> {
  try {
    await tx('images', 'readwrite', (s) => s.put(img));
  } catch {
    mem.images.set(img.id, img);
  }
}
export async function deleteImage(id: string): Promise<void> {
  try {
    await tx('images', 'readwrite', (s) => s.delete(id));
  } catch {
    mem.images.delete(id);
  }
}
export async function getKV<T>(key: string): Promise<T | undefined> {
  try {
    return await tx<T>('kv', 'readonly', (s) => s.get(key) as IDBRequest<T>);
  } catch {
    return mem.kv.get(key);
  }
}
export async function setKV<T>(key: string, v: T): Promise<boolean> {
  try {
    await tx('kv', 'readwrite', (s) => s.put(v as any, key));
    return true;
  } catch {
    mem.kv.set(key, v);
    return false;
  }
}
export async function deleteKV(key: string): Promise<void> {
  try {
    await tx('kv', 'readwrite', (s) => s.delete(key));
  } catch {
    mem.kv.delete(key);
  }
}

export async function requestPersistence() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch {
    /* ignore */
  }
}

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export const SETTINGS_KEY = 'settings';
export type { AppSettings };
