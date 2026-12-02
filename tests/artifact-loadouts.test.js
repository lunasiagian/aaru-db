import assert from 'node:assert/strict';
import {
  MAX_LOADOUTS_PER_CHAR,
  createLoadoutSnapshot,
  deleteCharLoadout,
  fingerprintArtifact,
  getCharLoadouts,
  renameCharLoadout,
  resolveLoadoutProvenance,
  upsertCharLoadout
} from '../js/artifact-loadouts.js';
import { stripStaticCatalogMetadata } from '../js/api.js';

const flower = {
  setKey: 'EmblemOfSeveredFate',
  slotKey: 'flower',
  level: 20,
  rarity: 5,
  mainStatKey: 'hp',
  location: 'Mitya',
  substats: [
    { key: 'critRate_', value: 10.5 },
    { key: 'critDMG_', value: 21.0 },
    { key: 'enerRech_', value: 5.2 },
    { key: 'atk_', value: 9.9 }
  ]
};

const plume = {
  setKey: 'EmblemOfSeveredFate',
  slotKey: 'plume',
  level: 16,
  rarity: 5,
  mainStatKey: 'atk',
  location: 'Mitya',
  substats: [
    { key: 'critRate_', value: 7.0 },
    { key: 'critDMG_', value: 14.0 },
    { key: 'enerRech_', value: 11.0 },
    { key: 'hp', value: 299 }
  ]
};

const sands = {
  setKey: 'EmblemOfSeveredFate',
  slotKey: 'sands',
  level: 20,
  rarity: 5,
  mainStatKey: 'enerRech_',
  location: 'Mitya',
  substats: [
    { key: 'critRate_', value: 6.6 },
    { key: 'critDMG_', value: 19.4 },
    { key: 'atk_', value: 5.8 },
    { key: 'eleMas', value: 23 }
  ]
};

// 1. Fingerprint determinism (substat ordering & decimal formatting)
const flowerReordered = {
  ...flower,
  substats: [
    { key: 'atk_', value: 9.9001 },
    { key: 'enerRech_', value: 5.2 },
    { key: 'critDMG_', value: 21 },
    { key: 'critRate_', value: 10.5 }
  ]
};
assert.equal(fingerprintArtifact(flower), fingerprintArtifact(flowerReordered));

// 2. Snapshot & stripStaticCatalogMetadata safety
const snap = createLoadoutSnapshot({
  id: 'al-1',
  name: 'Main DPS',
  weapon: { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1 },
  artifacts: [sands, flower, plume],
  combat: { maxHp: 39785, totalAtk: 1395, em: 23, er: 185.2, critRate: 62.5, critDmg: 198.4, dmgBonus: 46.6, subCv: 165.4 }
});
assert.equal(snap.artifacts[0].slotKey, 'flower');
assert.equal(snap.artifacts[1].slotKey, 'plume');
assert.equal(snap.artifacts[2].slotKey, 'sands');

const stripped = stripStaticCatalogMetadata(snap);
assert.equal(stripped.statSnap.hp, 39785);
assert.equal(stripped.statSnap.subCv, 165.4);
assert.equal(stripped.weapon.key, 'StaffOfHoma');
assert.equal(stripped.artifacts.length, 3);

// 3. Provenance resolution: 1 on owner, 1 robbed (and leveled up +16 -> +20!), 1 in bag, weapon robbed
const liveAccount = {
  artifacts: [
    { ...flower, location: 'Mitya' },
    {
      ...plume,
      level: 20,
      location: 'Jean',
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'critDMG_', value: 14.0 },
        { key: 'enerRech_', value: 11.0 },
        { key: 'hp', value: 299 }
      ]
    }
    // sands is unequipped (absent from account.artifacts)
  ],
  weapons: [
    { key: 'StaffOfHoma', level: 90, refinement: 1, location: 'HuTao' }
  ]
};

const prov = resolveLoadoutProvenance(snap, 'Mitya', liveAccount);
assert.equal(prov.totalPieces, 3);
assert.equal(prov.onOwnerCount, 1);
assert.equal(prov.robbedCount, 1);
assert.equal(prov.bagCount, 1);
assert.equal(prov.pieceStatus.get('flower').status, 'equipped');
assert.equal(prov.pieceStatus.get('plume').status, 'robbed');
assert.equal(prov.pieceStatus.get('plume').holderKey, 'Jean');
assert.equal(prov.pieceStatus.get('plume').leveledUp, true);
assert.equal(prov.pieceStatus.get('sands').status, 'bag');
assert.equal(prov.weaponStatus.status, 'robbed');
assert.equal(prov.weaponStatus.holderKey, 'HuTao');
assert.deepEqual(prov.robbedHolders.sort(), ['HuTao', 'Jean']);

// 4. CRUD & 6-loadout cap
let acc = { wallet: { mora: 1000000 } };
for (let i = 1; i <= MAX_LOADOUTS_PER_CHAR; i++) {
  acc.wallet = upsertCharLoadout(acc, 'Mitya', createLoadoutSnapshot({ id: `al-${i}`, name: `Build ${i}`, artifacts: [flower] }));
}
assert.equal(getCharLoadouts(acc, 'Mitya').length, MAX_LOADOUTS_PER_CHAR);
assert.throws(() => {
  upsertCharLoadout(acc, 'Mitya', createLoadoutSnapshot({ id: 'al-7', name: 'Build 7', artifacts: [flower] }));
}, /Maximum/);

acc.wallet = renameCharLoadout(acc, 'Mitya', 'al-1', 'Imaginarium Backup');
assert.equal(getCharLoadouts(acc, 'Mitya')[0].name, 'Imaginarium Backup');

acc.wallet = deleteCharLoadout(acc, 'Mitya', 'al-1');
assert.equal(getCharLoadouts(acc, 'Mitya').length, MAX_LOADOUTS_PER_CHAR - 1);

console.log('artifact-loadouts.test.js: all assertions passed!');
