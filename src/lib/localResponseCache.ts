const DATABASE_NAME = "carefinder-local-cache";
const STORE_NAME = "responses";
const DATABASE_VERSION = 1;
const MAX_RESPONSE_BYTES = 50_000_000;
const MAX_TOTAL_CACHE_BYTES = 50_000_000;
export const RESPONSE_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

type CachedResponse = {
  key: string;
  body: string;
  byteLength: number;
  createdAt: number;
  expiresAt: number;
};

export type LocalResponseCache = {
  get(key: string): Promise<string | undefined>;
  put(key: string, body: string): Promise<void>;
  delete(key: string): Promise<void>;
};

let databasePromise: Promise<IDBDatabase> | undefined;

export function isCacheableResponseSize(byteLength: number): boolean {
  return Number.isSafeInteger(byteLength) && byteLength >= 0 && byteLength < MAX_RESPONSE_BYTES;
}

export const MIN_CACHEABLE_RESPONSE_ELEMENTS = 11;

function isCachedResponse(value: unknown): value is CachedResponse {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<CachedResponse>;
  return (
    typeof entry.key === "string" &&
    typeof entry.body === "string" &&
    Number.isSafeInteger(entry.byteLength) &&
    typeof entry.byteLength === "number" &&
    entry.byteLength >= 0 &&
    typeof entry.createdAt === "number" &&
    Number.isFinite(entry.createdAt) &&
    typeof entry.expiresAt === "number" &&
    Number.isFinite(entry.expiresAt)
  );
}

function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  }

  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onerror = () => {
      settled = true;
      reject(request.error ?? new Error("Could not open the local response cache."));
    };
    request.onblocked = () => {
      settled = true;
      reject(new Error("The local response cache is blocked by another browser tab."));
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      request.result.onversionchange = () => {
        request.result.close();
        databasePromise = undefined;
      };
      resolve(request.result);
    };
  });

  databasePromise = pending;
  void pending.catch(() => {
    if (databasePromise === pending) databasePromise = undefined;
  });
  return pending;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local response cache request failed."));
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error("Local response cache transaction was aborted."));
    transaction.onerror = () => reject(transaction.error ?? new Error("Local response cache transaction failed."));
  });
}

async function deleteEntry(key: string): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(STORE_NAME, "readwrite");
  const completed = transactionComplete(transaction);
  transaction.objectStore(STORE_NAME).delete(key);
  await completed;
}

export const localResponseCache: LocalResponseCache = {
  async get(key) {
    const database = await openDatabase();
    const transaction = database.transaction(STORE_NAME, "readonly");
    const value: unknown = await requestResult(transaction.objectStore(STORE_NAME).get(key));
    if (!isCachedResponse(value)) {
      if (value !== undefined) await deleteEntry(key);
      return undefined;
    }
    if (value.expiresAt <= Date.now()) {
      await deleteEntry(key);
      return undefined;
    }
    return value.body;
  },

  async put(key, body) {
    const byteLength = new Blob([body]).size;
    if (!isCacheableResponseSize(byteLength)) return;

    const database = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAll();

      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("Local response cache transaction was aborted."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Local response cache transaction failed."));
      request.onerror = () => {
        reject(request.error ?? new Error("Could not inspect local response cache entries."));
        transaction.abort();
      };
      request.onsuccess = () => {
        try {
          const now = Date.now();
          const entries = request.result.filter(isCachedResponse);
          const activeEntries: CachedResponse[] = [];
          let totalBytes = 0;

          for (const entry of entries) {
            if (entry.expiresAt <= now) {
              store.delete(entry.key);
            } else if (entry.key !== key) {
              activeEntries.push(entry);
              totalBytes += entry.byteLength;
            }
          }

          activeEntries.sort((left, right) => left.createdAt - right.createdAt);
          while (totalBytes + byteLength > MAX_TOTAL_CACHE_BYTES && activeEntries.length > 0) {
            const oldest = activeEntries.shift();
            if (!oldest) break;
            store.delete(oldest.key);
            totalBytes -= oldest.byteLength;
          }

          store.put({
            key,
            body,
            byteLength,
            createdAt: now,
            expiresAt: now + RESPONSE_CACHE_TTL_MS,
          } satisfies CachedResponse);
        } catch (error) {
          transaction.abort();
          reject(error);
        }
      };
    });
  },

  delete: deleteEntry,
};
