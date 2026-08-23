/** Renderer-local persistence for the one selected Dream Skin package. */
import type { DreamSkinPackageInput } from './dream-skin.ts'

const DATABASE = 'deepseek-harness-ui-theme'
const STORE = 'dream-skin'
const ACTIVE_KEY = 'active'

/** Persistence face kept injectable so ThemeRuntime tests stay deterministic. */
export interface DreamSkinStorage {
  /** Load the last selected package, or null when none exists. */
  load: () => Promise<DreamSkinPackageInput | null>
  /** Replace the selected package. */
  save: (input: DreamSkinPackageInput) => Promise<void>
  /** Remove the selected package. */
  clear: () => Promise<void>
}

/**
 * Create IndexedDB storage, or an in-memory no-op face outside a browser.
 * @param databaseFactory - renderer IndexedDB implementation; injectable for tests.
 * @returns renderer-local persistence for the selected package.
 */
export function createDreamSkinStorage(databaseFactory?: IDBFactory): DreamSkinStorage {
  const factory = databaseFactory ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB
  if (factory === undefined) {
    return {
      load: () => Promise.resolve(null),
      save: () => Promise.resolve(),
      clear: () => Promise.resolve(),
    }
  }
  return {
    load: async () => await transaction(factory, 'readonly', async (store) => {
      const value = await request(store.get(ACTIVE_KEY) as IDBRequest<DreamSkinPackageInput | undefined>)
      return value ?? null
    }),
    save: async (input) => {
      await transaction(factory, 'readwrite', async (store) => { await request(store.put(input, ACTIVE_KEY)) })
    },
    clear: async () => {
      await transaction(factory, 'readwrite', async (store) => { await request(store.delete(ACTIVE_KEY)) })
    },
  }
}

async function openDatabase(databaseFactory: IDBFactory): Promise<IDBDatabase> {
  return await new Promise((resolve, reject) => {
    const opening = databaseFactory.open(DATABASE, 1)
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE)
    }
    opening.onerror = () => { reject(opening.error ?? new Error('Dream Skin storage could not open')) }
    opening.onsuccess = () => { resolve(opening.result) }
  })
}

async function transaction<T>(
  databaseFactory: IDBFactory,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => Promise<T>,
): Promise<T> {
  const database = await openDatabase(databaseFactory)
  try {
    const tx = database.transaction(STORE, mode)
    const result = await run(tx.objectStore(STORE))
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => { resolve() }
      tx.onabort = () => { reject(tx.error ?? new Error('Dream Skin storage transaction aborted')) }
      tx.onerror = () => { reject(tx.error ?? new Error('Dream Skin storage transaction failed')) }
    })
    return result
  } finally {
    database.close()
  }
}

async function request<T>(operation: IDBRequest<T>): Promise<T> {
  return await new Promise((resolve, reject) => {
    operation.onerror = () => { reject(operation.error ?? new Error('Dream Skin storage request failed')) }
    operation.onsuccess = () => { resolve(operation.result) }
  })
}
