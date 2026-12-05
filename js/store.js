// Tiny IndexedDB wrapper. Everything the user creates lives here, on their device.
const DB_NAME = 'cooking-buddy';
const DB_VERSION = 2;
export const STORES = ['kv', 'recipes', 'photos', 'logs', 'cabinet', 'prices', 'people', 'equipment', 'shopping', 'receiptDict', 'eats', 'waste'];

let dbp = null;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: s === 'kv' ? 'key' : 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(store, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then(r => { result = r; });
    t.oncomplete = () => resolve(result && result.result !== undefined && result instanceof IDBRequest ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const db = {
  async get(store, id) { const d = await open(); return reqP(d.transaction(store).objectStore(store).get(id)); },
  async all(store) { const d = await open(); return reqP(d.transaction(store).objectStore(store).getAll()); },
  put(store, value) { return tx(store, 'readwrite', s => { s.put(value); }); },
  putMany(store, values) { return tx(store, 'readwrite', s => { for (const v of values) s.put(v); }); },
  del(store, id) { return tx(store, 'readwrite', s => { s.delete(id); }); },
  clear(store) { return tx(store, 'readwrite', s => { s.clear(); }); },
  async getKV(key, fallback = null) { const r = await this.get('kv', key); return r ? r.value : fallback; },
  setKV(key, value) { return this.put('kv', { key, value }); },
  async persist() { try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { } return false; }
};
