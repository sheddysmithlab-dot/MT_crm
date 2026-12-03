/**
 * In-memory store replacing Dexie/IndexedDB for live MySQL-first CRM.
 * Survives only for the tab lifetime — hydrate from API after login.
 */

function clone(row) {
  if (!row || typeof row !== 'object') return row;
  try {
    return structuredClone(row);
  } catch {
    return JSON.parse(JSON.stringify(row));
  }
}

class MemoryWhere {
  constructor(map, indexKey) {
    this._map = map;
    this._indexKey = indexKey;
  }

  equals(value) {
    const want = value;
    const rows = [];
    for (const row of this._map.values()) {
      if (row && row[this._indexKey] === want) rows.push(clone(row));
    }
    return {
      toArray: async () => rows,
      first: async () => (rows[0] ? clone(rows[0]) : undefined),
      count: async () => rows.length,
      delete: async () => {
        let n = 0;
        for (const [id, row] of [...this._map.entries()]) {
          if (row && row[this._indexKey] === want) {
            this._map.delete(id);
            n += 1;
          }
        }
        return n;
      },
    };
  }
}

export class MemoryTable {
  constructor(name, keyPath = 'id') {
    this.name = name;
    this.keyPath = keyPath;
    this._map = new Map();
  }

  _keyOf(record) {
    if (!record) return null;
    return record[this.keyPath] ?? record.id;
  }

  async get(id) {
    if (id == null) return undefined;
    const row = this._map.get(String(id));
    return row ? clone(row) : undefined;
  }

  async put(record) {
    const key = this._keyOf(record);
    if (key == null) throw new Error(`MemoryTable.put: missing ${this.keyPath}`);
    this._map.set(String(key), clone({ ...record, [this.keyPath]: key }));
    return key;
  }

  async add(record) {
    const key = this._keyOf(record);
    if (key == null) throw new Error(`MemoryTable.add: missing ${this.keyPath}`);
    if (this._map.has(String(key))) throw new Error(`Key already exists: ${key}`);
    this._map.set(String(key), clone({ ...record, [this.keyPath]: key }));
    return key;
  }

  async delete(id) {
    this._map.delete(String(id));
  }

  async clear() {
    this._map.clear();
  }

  async toArray() {
    return [...this._map.values()].map(clone);
  }

  async count() {
    return this._map.size;
  }

  async bulkPut(records = []) {
    for (const record of records) {
      await this.put(record);
    }
  }

  async bulkGet(ids = []) {
    return Promise.all(ids.map((id) => this.get(id)));
  }

  where(indexKey) {
    return new MemoryWhere(this._map, indexKey);
  }

  // Dexie-compatible no-ops used by some helpers
  orderBy() {
    const self = this;
    return {
      reverse: () => ({
        toArray: async () => {
          const rows = await self.toArray();
          return rows.reverse();
        },
      }),
      toArray: async () => self.toArray(),
    };
  }
}

export class MemoryDatabase {
  constructor(storeDefs = {}) {
    this._tables = new Map();
    for (const [name, keyPath] of Object.entries(storeDefs)) {
      this._tables.set(name, new MemoryTable(name, keyPath || 'id'));
    }
  }

  table(name) {
    if (!this._tables.has(name)) {
      this._tables.set(name, new MemoryTable(name, 'id'));
    }
    return this._tables.get(name);
  }

  /** Dexie-compatible: run fn immediately (no real transaction isolation). */
  async transaction(_mode, _tables, fn) {
    if (typeof fn === 'function') return fn();
    if (typeof _tables === 'function') return _tables();
    return undefined;
  }

  /** Dexie-like property access: db.customers */
  _ensureProp(name) {
    if (!Object.prototype.hasOwnProperty.call(this, name)) {
      Object.defineProperty(this, name, {
        get: () => this.table(name),
        enumerable: false,
      });
    }
  }
}

let memoryDb = null;

export function getMemoryDatabase(storeDefs) {
  if (!memoryDb) {
    memoryDb = new MemoryDatabase(storeDefs || {});
    if (storeDefs) {
      for (const name of Object.keys(storeDefs)) memoryDb._ensureProp(name);
    }
  }
  return memoryDb;
}

export function resetMemoryDatabase() {
  memoryDb = null;
}

/** One-shot wipe of legacy Dexie so old cached rows cannot confuse live mode. */
export async function wipeLegacyIndexedDb(dbName = 'malwa_crm_db') {
  if (typeof indexedDB === 'undefined') return;
  try {
    const flag = 'malwa_idb_wiped_v1';
    if (localStorage.getItem(flag) === '1') return;
    await new Promise((resolve) => {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
    localStorage.setItem(flag, '1');
    console.log('[memoryCache] wiped legacy IndexedDB', dbName);
  } catch (err) {
    console.warn('[memoryCache] wipe failed', err?.message || err);
  }
}
