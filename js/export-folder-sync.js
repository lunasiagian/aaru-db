/**
 * Link Export Folder Sync Engine (js/export-folder-sync.js)
 * Uses the browser File System Access API (Chrome/Edge Desktop) to watch a user's
 * local Irminsul export directory for newer GOOD v3 JSON scans, with per-account
 * filename filtering and a wrong-account roster safety guard.
 */

const IDB_NAME = 'aaru_export_folders_v1';
const IDB_STORE = 'handles';
const CONFIG_PREFIX = 'aaru_export_folder_cfg_v1_';

export function isExportFolderSupported() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function openHandleDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open handle DB'));
  });
}

export async function saveFolderHandle(username, handle) {
  const db = await openHandleDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(handle, String(username || '').toLowerCase());
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save folder handle'));
  });
}

export async function loadFolderHandle(username) {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(String(username || '').toLowerCase());
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function clearFolderHandle(username) {
  try {
    const db = await openHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(String(username || '').toLowerCase());
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup failures
  }
}

export function getFolderConfig(username) {
  try {
    const raw = localStorage.getItem(CONFIG_PREFIX + String(username || '').toLowerCase());
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      filterText: String(parsed.filterText || ''),
      lastSyncedName: String(parsed.lastSyncedName || ''),
      lastSyncedMs: Number(parsed.lastSyncedMs || 0),
      dismissedMs: Number(parsed.dismissedMs || 0)
    };
  } catch {
    return { filterText: '', lastSyncedName: '', lastSyncedMs: 0, dismissedMs: 0 };
  }
}

export function setFolderConfig(username, patch) {
  const prev = getFolderConfig(username);
  const next = { ...prev, ...patch };
  try {
    localStorage.setItem(CONFIG_PREFIX + String(username || '').toLowerCase(), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function clearFolderConfig(username) {
  try {
    localStorage.removeItem(CONFIG_PREFIX + String(username || '').toLowerCase());
  } catch {
    // ignore
  }
}

/**
 * Pure filename matcher for shared Irminsul export folders (e.g. filterText = "luna").
 */
export function matchesExportFilename(filename, filterText = '') {
  const name = String(filename || '');
  if (!name.toLowerCase().endsWith('.json')) return false;
  const q = String(filterText || '').trim().toLowerCase();
  if (!q) return true;
  return name.toLowerCase().includes(q);
}

/**
 * Formats a relative timestamp (e.g. "just now", "4m ago", "2h ago", "3d ago").
 */
export function formatRelativeScanAge(lastModifiedMs, nowMs = Date.now()) {
  const diffSec = Math.max(0, Math.floor((nowMs - Number(lastModifiedMs || 0)) / 1000));
  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

/**
 * Prompts the user to pick their Irminsul export directory and persists the handle for this user.
 */
export async function pickAndLinkExportFolder(username) {
  if (!isExportFolderSupported()) {
    throw new Error('Link Export Folder requires Desktop Chrome or Edge.');
  }
  const handle = await window.showDirectoryPicker({ mode: 'read' });
  await saveFolderHandle(username, handle);
  return { folderName: handle.name || 'Linked Folder', handle };
}

/**
 * Scans the linked export directory for the newest matching .json file.
 * Set requestPermission = true ONLY inside a direct user click handler.
 */
export async function scanLinkedFolder(username, { requestPermission = false } = {}) {
  if (!isExportFolderSupported() || !username) {
    return { status: 'unsupported' };
  }
  const handle = await loadFolderHandle(username);
  if (!handle) {
    return { status: 'none' };
  }

  const folderName = handle.name || 'Linked Folder';
  let perm = 'denied';
  try {
    perm = await handle.queryPermission({ mode: 'read' });
    if (perm !== 'granted' && requestPermission) {
      perm = await handle.requestPermission({ mode: 'read' });
    }
  } catch {
    perm = 'denied';
  }

  if (perm !== 'granted') {
    return { status: 'needs_permission', folderName };
  }

  const cfg = getFolderConfig(username);
  let newestFile = null;
  let newestMeta = null;

  try {
    for await (const [name, entry] of handle.entries()) {
      if (entry.kind !== 'file') continue;
      if (!matchesExportFilename(name, cfg.filterText)) continue;
      const file = await entry.getFile();
      if (!newestMeta || file.lastModified > newestMeta.lastModified) {
        newestFile = file;
        newestMeta = { fileName: name, lastModified: file.lastModified };
      }
    }
  } catch (err) {
    return { status: 'error', folderName, error: err?.message || 'Could not read export folder.' };
  }

  if (!newestFile || !newestMeta) {
    return { status: 'empty', folderName, filterText: cfg.filterText };
  }

  const isNewer =
    newestMeta.lastModified > (cfg.lastSyncedMs || 0) ||
    (cfg.lastSyncedName && newestMeta.fileName !== cfg.lastSyncedName && newestMeta.lastModified >= (cfg.lastSyncedMs || 0));

  if (!isNewer) {
    return { status: 'up_to_date', folderName, fileName: newestMeta.fileName, lastModified: newestMeta.lastModified };
  }

  const isDismissed = newestMeta.lastModified <= (cfg.dismissedMs || 0);
  return {
    status: 'new_scan',
    folderName,
    file: newestFile,
    fileName: newestMeta.fileName,
    lastModified: newestMeta.lastModified,
    isDismissed
  };
}

/**
 * Wrong-Account Safety Guard:
 * Checks whether an incoming GOOD v3 scan looks like a different Genshin account
 * than the signed-in account (e.g. husband's PS5 scan accidentally dropped into Luna's account).
 */
export function evaluateAccountRosterMatch(account, parsedGood) {
  const existingChars = Array.isArray(account?.characters) ? account.characters : [];
  const incomingChars = Array.isArray(parsedGood?.characters) ? parsedGood.characters : [];

  // Brand-new or small accounts shouldn't trigger false mismatch warnings
  if (existingChars.length < 10 || incomingChars.length === 0) {
    return { mismatch: false, overlapPct: 100, missingHighLv: [], reason: '' };
  }

  const incomingMap = new Map(incomingChars.map((c) => [c.key, c]));
  let overlapCount = 0;
  const missingHighLv = [];
  let levelDropCount = 0;

  for (const c of existingChars) {
    const inc = incomingMap.get(c.key);
    if (inc) {
      overlapCount += 1;
      if ((Number(c.level) || 1) >= 80 && (Number(inc.level) || 1) <= (Number(c.level) || 1) - 20) {
        levelDropCount += 1;
      }
    } else if ((Number(c.level) || 1) >= 80) {
      missingHighLv.push(c.key);
    }
  }

  const overlapPct = Math.round((overlapCount / existingChars.length) * 100);
  const tooManyMissing = missingHighLv.length >= 4;
  const tooManyDrops = levelDropCount >= 4;
  const lowOverlap = overlapPct < 65;

  if (lowOverlap || tooManyMissing || tooManyDrops) {
    const parts = [];
    if (lowOverlap) parts.push(`only ${overlapPct}% character overlap`);
    if (missingHighLv.length) parts.push(`${missingHighLv.length} Lv.80+ characters missing (${missingHighLv.slice(0, 4).join(', ')})`);
    if (levelDropCount) parts.push(`${levelDropCount} Lv.80+ characters dropped by 20+ levels`);
    return {
      mismatch: true,
      overlapPct,
      missingHighLv,
      reason: `This scan looks like a different Genshin account (${parts.join(' · ')}). Double-check the file before syncing!`
    };
  }

  return { mismatch: false, overlapPct, missingHighLv: [], reason: '' };
}
