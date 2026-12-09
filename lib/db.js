'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'db.json');

let store = {};
let pgPool = null;
let usePg = false;
let storageType = 'File';

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadFile() {
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      store = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    } catch (e) {
      console.error('[db] db.json 解析失败，使用空库:', e.message);
      store = {};
    }
  }
}

function saveFile() {
  ensureDir();
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

async function migratePg() {
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS records (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT now(),
      PRIMARY KEY (collection, id)
    );
  `);
}

async function loadPg() {
  const { rows } = await pgPool.query('SELECT collection, data FROM records');
  const tmp = {};
  for (const r of rows) {
    if (!tmp[r.collection]) tmp[r.collection] = [];
    tmp[r.collection].push(r.data);
  }
  return tmp;
}

async function persistPg(collections) {
  const client = await pgPool.connect();
  try {
    await client.query('BEGIN');
    for (const name of collections) {
      await client.query('DELETE FROM records WHERE collection = $1', [name]);
      const arr = store[name] || [];
      for (const rec of arr) {
        await client.query(
          'INSERT INTO records (collection, id, data, updated_at) VALUES ($1,$2,$3, now())',
          [name, rec.id, JSON.stringify(rec)]
        );
      }
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

async function init() {
  loadFile();
  if (process.env.DATABASE_URL) {
    try {
      const { Pool } = require('pg');
      pgPool = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 5
      });
      await pgPool.query('SELECT 1');
      await migratePg();
      const pgData = await loadPg();
      // 云端有数据则以云端为准
      if (Object.keys(pgData).length > 0) {
        store = pgData;
      }
      usePg = true;
      storageType = 'PostgreSQL';
    } catch (e) {
      console.error('[db] PostgreSQL 连接失败，回退到本地文件存储:', e.message);
      usePg = false;
      pgPool = null;
      storageType = 'File';
    }
  }
  return storageType;
}

function coll(name) {
  if (!Array.isArray(store[name])) store[name] = [];
  return store[name];
}

function list(name) {
  return store[name] || [];
}

function get(name, id) {
  return (store[name] || []).find((x) => x.id === id) || null;
}

// 持久化：写文件 + （若启用 PG）同步指定集合
async function persist(collections) {
  saveFile();
  if (usePg && collections && collections.length) {
    try {
      await persistPg(collections);
    } catch (e) {
      console.error('[db] 同步到 PostgreSQL 失败（本地文件已保存）:', e.message);
    }
  }
}

function all() { return store; }

module.exports = { init, coll, list, get, persist, all, storageType: () => storageType, isPg: () => usePg };
