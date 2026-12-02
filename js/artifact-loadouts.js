/**
 * Artifact Loadouts & Piece Provenance Engine (js/artifact-loadouts.js)
 * Shared by Desktop Observatory (prototype-app.js) and iOS Mobile App (mobile-ios-app.js).
 *
 * Persisted inside account.wallet.artifactLoadouts[charKey] (zero-redeploy cloud sync
 * via existing saveAccountSection(user, 'wallet', account.wallet)).
 */

export const MAX_LOADOUTS_PER_CHAR = 6;
const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'];

function normSubstatVal(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(1)) : 0;
}

function canonicalSubstats(substats) {
  return (Array.isArray(substats) ? substats : [])
    .filter((s) => s && s.key)
    .map((s) => ({ key: String(s.key), value: normSubstatVal(s.value) }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.value - b.value);
}

/**
 * Deterministic fingerprint for an artifact piece based on its rolled identity.
 */
export function fingerprintArtifact(art) {
  if (!art || !art.setKey || !art.slotKey) return '';
  const subs = canonicalSubstats(art.substats)
    .map((s) => `${s.key}:${s.value.toFixed(1)}`)
    .join(',');
  return [
    String(art.setKey),
    String(art.slotKey),
    Number(art.rarity) || 5,
    Number(art.level) || 0,
    String(art.mainStatKey || ''),
    subs
  ].join('|');
}

/**
 * Checks whether a candidate live artifact is likely the same piece after being leveled up
 * (same set, slot, rarity, mainStat, level >= saved level, and >= 3 matching substat keys with values >= saved).
 */
function isLevelUpgradedMatch(saved, live) {
  if (!saved || !live) return false;
  if (saved.setKey !== live.setKey || saved.slotKey !== live.slotKey) return false;
  if ((Number(saved.rarity) || 5) !== (Number(live.rarity) || 5)) return false;
  if (saved.mainStatKey !== live.mainStatKey) return false;
  if ((Number(live.level) || 0) < (Number(saved.level) || 0)) return false;

  const savedSubs = canonicalSubstats(saved.substats);
  const liveMap = new Map(canonicalSubstats(live.substats).map((s) => [s.key, s.value]));
  if (savedSubs.length < 3) return false;

  let matched = 0;
  for (const s of savedSubs) {
    const lv = liveMap.get(s.key);
    if (lv !== undefined && lv + 0.05 >= s.value) matched += 1;
  }
  return matched >= Math.min(3, savedSubs.length);
}

/**
 * Returns the array of saved loadouts for a character (safe read).
 */
export function getCharLoadouts(account, charKey) {
  const map = account?.wallet?.artifactLoadouts;
  if (!map || typeof map !== 'object') return [];
  const list = map[charKey];
  return Array.isArray(list) ? list : [];
}

/**
 * Creates a clean, compact loadout snapshot from the character's live weapon, artifacts, and combat stats.
 */
export function createLoadoutSnapshot({ id, name, weapon, artifacts, combat }) {
  const cleanArtifacts = (Array.isArray(artifacts) ? artifacts : [])
    .filter((a) => a && a.setKey && a.slotKey)
    .map((a) => ({
      setKey: String(a.setKey),
      slotKey: String(a.slotKey),
      level: Number(a.level) || 0,
      rarity: Number(a.rarity) || 5,
      mainStatKey: String(a.mainStatKey || ''),
      substats: canonicalSubstats(a.substats)
    }))
    .sort((a, b) => SLOT_ORDER.indexOf(a.slotKey) - SLOT_ORDER.indexOf(b.slotKey));

  const cleanWeapon = weapon?.key
    ? {
        key: String(weapon.key),
        level: Number(weapon.level) || 1,
        ascension: Number(weapon.ascension) || 0,
        refinement: Number(weapon.refinement) || 1
      }
    : null;

  const cleanStats = combat
    ? {
        hp: Math.round(Number(combat.maxHp) || 0),
        atk: Math.round(Number(combat.totalAtk) || 0),
        em: Math.round(Number(combat.em) || 0),
        er: Number((Number(combat.er) || 100).toFixed(1)),
        critRate: Number((Number(combat.critRate) || 5).toFixed(1)),
        critDmg: Number((Number(combat.critDmg) || 50).toFixed(1)),
        dmgBonus: Number((Number(combat.dmgBonus) || 0).toFixed(1)),
        subCv: Number((Number(combat.subCv) || 0).toFixed(1))
      }
    : null;

  return {
    id: id || `al-${Date.now()}`,
    name: String(name || 'Loadout').trim().slice(0, 36) || 'Loadout',
    savedAt: new Date().toISOString(),
    weapon: cleanWeapon,
    artifacts: cleanArtifacts,
    statSnap: cleanStats
  };
}

/**
 * Upserts a loadout into account.wallet.artifactLoadouts[charKey] (enforces MAX_LOADOUTS_PER_CHAR).
 * Returns the updated wallet object ready to persist via saveAccountSection(user, 'wallet', wallet).
 */
export function upsertCharLoadout(account, charKey, loadout) {
  const prevWallet = account?.wallet && typeof account.wallet === 'object' ? account.wallet : {};
  const prevMap = prevWallet.artifactLoadouts && typeof prevWallet.artifactLoadouts === 'object' ? prevWallet.artifactLoadouts : {};
  const prevList = Array.isArray(prevMap[charKey]) ? prevMap[charKey] : [];
  const existsIdx = prevList.findIndex((l) => l.id === loadout.id);

  let nextList;
  if (existsIdx >= 0) {
    nextList = prevList.map((l, i) => (i === existsIdx ? loadout : l));
  } else {
    if (prevList.length >= MAX_LOADOUTS_PER_CHAR) {
      throw new Error(`Maximum of ${MAX_LOADOUTS_PER_CHAR} saved loadouts per character reached.`);
    }
    nextList = [...prevList, loadout];
  }

  return {
    ...prevWallet,
    artifactLoadouts: {
      ...prevMap,
      [charKey]: nextList
    }
  };
}

export function renameCharLoadout(account, charKey, loadoutId, newName) {
  const cleanName = String(newName || '').trim().slice(0, 36);
  if (!cleanName) throw new Error('Loadout name cannot be empty.');
  const prevWallet = account?.wallet && typeof account.wallet === 'object' ? account.wallet : {};
  const prevMap = prevWallet.artifactLoadouts && typeof prevWallet.artifactLoadouts === 'object' ? prevWallet.artifactLoadouts : {};
  const prevList = Array.isArray(prevMap[charKey]) ? prevMap[charKey] : [];
  const nextList = prevList.map((l) => (l.id === loadoutId ? { ...l, name: cleanName } : l));
  return {
    ...prevWallet,
    artifactLoadouts: {
      ...prevMap,
      [charKey]: nextList
    }
  };
}

export function deleteCharLoadout(account, charKey, loadoutId) {
  const prevWallet = account?.wallet && typeof account.wallet === 'object' ? account.wallet : {};
  const prevMap = prevWallet.artifactLoadouts && typeof prevWallet.artifactLoadouts === 'object' ? prevWallet.artifactLoadouts : {};
  const prevList = Array.isArray(prevMap[charKey]) ? prevMap[charKey] : [];
  const nextList = prevList.filter((l) => l.id !== loadoutId);
  const nextMap = { ...prevMap };
  if (nextList.length) nextMap[charKey] = nextList;
  else delete nextMap[charKey];
  return {
    ...prevWallet,
    artifactLoadouts: nextMap
  };
}

/**
 * Resolves live custody/provenance for every artifact piece and weapon in a saved loadout
 * against the account's current GOOD v3 state (account.artifacts & account.weapons).
 */
export function resolveLoadoutProvenance(loadout, charKey, account) {
  const liveArts = Array.isArray(account?.artifacts) ? account.artifacts : [];
  const liveWeps = Array.isArray(account?.weapons) ? account.weapons : [];
  const savedArts = Array.isArray(loadout?.artifacts) ? loadout.artifacts : [];

  // Index live equipped artifacts by exact fingerprint
  const byFp = new Map();
  liveArts.forEach((a, idx) => {
    const fp = fingerprintArtifact(a);
    if (!fp) return;
    if (!byFp.has(fp)) byFp.set(fp, []);
    byFp.get(fp).push({ art: a, idx });
  });

  const usedIndices = new Set();
  const pieceStatus = new Map();
  const robbedHoldersSet = new Set();
  let onOwnerCount = 0;
  let robbedCount = 0;
  let bagCount = 0;

  for (const saved of savedArts) {
    const fp = fingerprintArtifact(saved);
    const exactPool = (byFp.get(fp) || []).filter((entry) => !usedIndices.has(entry.idx));

    // Prefer a match currently on charKey if identical duplicates exist
    let picked = exactPool.find((entry) => entry.art.location === charKey) || exactPool[0] || null;
    let leveledUp = false;

    // Fallback: match if piece was leveled up since saving
    if (!picked) {
      const candidates = [];
      liveArts.forEach((a, idx) => {
        if (usedIndices.has(idx)) return;
        if (isLevelUpgradedMatch(saved, a)) candidates.push({ art: a, idx });
      });
      picked = candidates.find((c) => c.art.location === charKey) || candidates[0] || null;
      if (picked) leveledUp = true;
    }

    if (picked) {
      usedIndices.add(picked.idx);
      const holderKey = picked.art.location || '';
      if (holderKey === charKey) {
        onOwnerCount += 1;
        pieceStatus.set(saved.slotKey, { status: 'equipped', holderKey, leveledUp });
      } else if (holderKey) {
        robbedCount += 1;
        robbedHoldersSet.add(holderKey);
        pieceStatus.set(saved.slotKey, { status: 'robbed', holderKey, leveledUp });
      } else {
        bagCount += 1;
        pieceStatus.set(saved.slotKey, { status: 'bag', holderKey: '', leveledUp });
      }
    } else {
      bagCount += 1;
      pieceStatus.set(saved.slotKey, { status: 'bag', holderKey: '', leveledUp: false });
    }
  }

  // Resolve weapon provenance
  let weaponStatus = null;
  if (loadout?.weapon?.key) {
    const sw = loadout.weapon;
    const sameKey = liveWeps.filter((w) => w && w.key === sw.key);
    const exactMatches = sameKey.filter(
      (w) => (Number(w.level) || 1) === (Number(sw.level) || 1) && (Number(w.refinement) || 1) === (Number(sw.refinement) || 1)
    );
    const pool = exactMatches.length ? exactMatches : sameKey;
    const pickedWep =
      pool.find((w) => w.location === charKey) ||
      pool.find((w) => !w.location) ||
      pool[0] ||
      null;

    if (!pickedWep) {
      weaponStatus = { status: 'missing', holderKey: '' };
    } else if (pickedWep.location === charKey) {
      weaponStatus = { status: 'equipped', holderKey: charKey };
    } else if (pickedWep.location) {
      weaponStatus = { status: 'robbed', holderKey: pickedWep.location };
      robbedHoldersSet.add(pickedWep.location);
    } else {
      weaponStatus = { status: 'vault', holderKey: '' };
    }
  }

  return {
    totalPieces: savedArts.length,
    onOwnerCount,
    robbedCount,
    bagCount,
    robbedHolders: [...robbedHoldersSet],
    pieceStatus,
    weaponStatus
  };
}
