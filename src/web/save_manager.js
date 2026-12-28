import { LAYOUT } from "./generated_layout.js";

const SAVE_MAGIC = 0x45534156; // "ESAV"
const DB_NAME = "entropy_saves_v1";
const STORE_NAME = "snapshots";
const DEFAULT_SLOT = "quicksave";

// Authoritative simulation arenas persisted in a save file (static tables & render buffer are rebuilt!)
const SAVE_ARENAS = [
  { base: LAYOUT.HEADER_BASE,       size: LAYOUT.HEADER_SIZE },
  { base: LAYOUT.WORLD_CHUNKS_BASE, size: LAYOUT.WORLD_CHUNKS_SIZE },
  { base: LAYOUT.ECS_POOLS_BASE,    size: LAYOUT.ECS_POOLS_SIZE },
  { base: LAYOUT.ITEMS_BASE,        size: LAYOUT.ITEMS_POOL_SIZE },
];

/**
 * Pure binary snapshot serializer (works identically in browser & headless Node.js tests).
 */
export function serializeWasmState(memoryBuffer) {
  let payloadBytes = 0;
  for (const a of SAVE_ARENAS) payloadBytes += a.size;

  const out = new Uint8Array(16 + payloadBytes);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, SAVE_MAGIC, true);
  dv.setUint32(4, LAYOUT.ABI_VERSION, true);
  dv.setUint32(8, SAVE_ARENAS.length, true);
  dv.setUint32(12, payloadBytes, true);

  let off = 16;
  const src = new Uint8Array(memoryBuffer);
  for (const a of SAVE_ARENAS) {
    out.set(src.subarray(a.base, a.base + a.size), off);
    off += a.size;
  }
  return out;
}

/**
 * Pure binary snapshot loader. Preserves boot-packed static item/recipe counts.
 */
export function deserializeWasmState(memoryBuffer, bytes) {
  if (!bytes || bytes.byteLength < 16) {
    throw new Error("Invalid save file (too small).");
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const arenaCount = dv.getUint32(8, true);
  const payloadBytes = dv.getUint32(12, true);

  if (magic !== SAVE_MAGIC) throw new Error("Save file magic mismatch.");
  if (version !== LAYOUT.ABI_VERSION) {
    throw new Error(`Save ABI version ${version} does not match current version ${LAYOUT.ABI_VERSION}.`);
  }
  if (arenaCount !== SAVE_ARENAS.length || bytes.byteLength < 16 + payloadBytes) {
    throw new Error("Corrupted or truncated save snapshot.");
  }

  // Preserve current static definition counts packed at boot
  const hdrView = new DataView(memoryBuffer);
  const itemDefCount = hdrView.getInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_ITEM_DEF_COUNT, true);
  const recipeDefCount = hdrView.getInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_RECIPE_DEF_COUNT, true);

  const dst = new Uint8Array(memoryBuffer);
  let off = 16;
  for (const a of SAVE_ARENAS) {
    dst.set(bytes.subarray(off, off + a.size), a.base);
    off += a.size;
  }

  hdrView.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_ITEM_DEF_COUNT, itemDefCount, true);
  hdrView.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_RECIPE_DEF_COUNT, recipeDefCount, true);
  // Clear transient command/path queues on load
  hdrView.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_CMD_COUNT, 0, true);
  hdrView.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_ACTIVE_PATH_LEN, 0, true);
  hdrView.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_ACTIVE_PATH_IDX, 0, true);
  return true;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveToIndexedDB(memoryBuffer, slot = DEFAULT_SLOT) {
  const bytes = serializeWasmState(memoryBuffer);
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ bytes, savedAt: Date.now() }, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return bytes.byteLength;
}

export async function loadFromIndexedDB(memoryBuffer, slot = DEFAULT_SLOT) {
  const db = await openDb();
  const record = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(slot);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!record || !record.bytes) return null;
  deserializeWasmState(memoryBuffer, new Uint8Array(record.bytes));
  return record.savedAt;
}
