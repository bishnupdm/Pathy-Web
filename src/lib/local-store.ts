/**
 * A few named values kept in this browser's IndexedDB.
 *
 * Never `localStorage` for anything the application works from
 * (docs/PRD.md §8). A browser that refuses storage, as some private windows do,
 * reads as one that has nothing stored: the application still works online.
 */
const DATABASE = "labman";
const STORE = "values";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("No local storage."));
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  if (typeof indexedDB === "undefined") return undefined;
  try {
    const database = await open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(STORE, mode);
        const request = work(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error ?? new Error("Not stored."));
      });
    } finally {
      database.close();
    }
  } catch {
    return undefined;
  }
}

export const readLocal = <T>(key: string): Promise<T | undefined> =>
  run<T>("readonly", (store) => store.get(key) as IDBRequest<T>);

export async function writeLocal(key: string, value: unknown): Promise<void> {
  await run("readwrite", (store) => store.put(value, key));
}

export async function removeLocal(key: string): Promise<void> {
  await run("readwrite", (store) => store.delete(key));
}
