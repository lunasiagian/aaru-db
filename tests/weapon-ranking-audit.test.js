import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SIGNATURE_WEAPONS as TAXONOMY_SIGS } from '../js/science/kit-taxonomy.js';
import {
  applySandboxContext,
  rankWeaponsByVector,
  SIGNATURE_WEAPONS as CONTEXT_SIGS
} from '../js/science/context-engine.js';

const kits = JSON.parse(fs.readFileSync('data/kit_profiles.json', 'utf8')).profiles || {};
const weps = JSON.parse(fs.readFileSync('data/weapons_index.json', 'utf8')).weapons || [];
const wepByKey = new Map(weps.map((w) => [w.key, w]));
const wepByName = new Map(weps.map((w) => [w.name, w]));

// 1. Zero broken signature mappings in kit-taxonomy.js and context-engine.js
for (const [charKey, val] of Object.entries(TAXONOMY_SIGS)) {
  const names = typeof val === 'string' ? [val] : Object.values(val || {});
  for (const n of names) {
    if (!n) continue;
    const norm = n.replace(/[^a-zA-Z0-9]/g, '');
    assert.ok(wepByName.has(n) || wepByKey.has(norm), `Broken kit-taxonomy signature: ${charKey} -> ${n}`);
  }
}
for (const [charKey, key] of Object.entries(CONTEXT_SIGS)) {
  assert.ok(wepByKey.has(key), `Broken context-engine signature: ${charKey} -> ${key}`);
}

// 2. Zero off-scaler def_scale / hp_scale leaks at #1 across all 127 characters
for (const [charKey, profile] of Object.entries(kits)) {
  if (!profile || !profile.weaponType) continue;
  const cm = { key: charKey, name: profile.name || charKey, element: profile.element, weaponType: profile.weaponType };
  const roles = Array.isArray(profile.roleModes) ? profile.roleModes : [];
  const role = roles[0]?.label || roles[0]?.role || profile.defaultRole || 'On-Field Carry';
  const ctx = applySandboxContext(profile, { charKey, activeLens: role, deploymentMode: 'abyss' });
  ctx.charKey = charKey;
  ctx.activeLens = role;
  const ranked = rankWeaponsByVector(cm, profile, ctx, weps, [], null, {});
  if (!ranked.length) continue;

  const top1 = ranked[0];
  const scaler = profile.primaryScaler || 'atk_';
  const isHeal = Boolean(profile.features?.has_heal);
  assert.ok(
    !((top1.mechanicTags || []).includes('def_scale') && scaler !== 'def_'),
    `DEF-scaling weapon ${top1.name} leaked to #1 on non-DEF character ${charKey} (${scaler})`
  );
  assert.ok(
    !(
      (top1.mechanicTags || []).includes('hp_scale') &&
      scaler !== 'hp_' &&
      !isHeal &&
      top1.key !== 'ThrillingTalesOfDragonSlayers'
    ),
    `HP-scaling weapon ${top1.name} leaked to #1 on non-HP/non-healer character ${charKey} (${scaler})`
  );
}

// 3. Key regression anchors (Varka, Nicole, Neuvillette, Furina, Wriothesley, Zhongli)
const rankFor = (charKey, role) => {
  const p = kits[charKey];
  const cm = { key: charKey, name: p.name || charKey, element: p.element, weaponType: p.weaponType };
  const ctx = applySandboxContext(p, { charKey, activeLens: role, deploymentMode: 'abyss' });
  ctx.charKey = charKey;
  ctx.activeLens = role;
  return rankWeaponsByVector(cm, p, ctx, weps, [], null, {});
};

const varka = rankFor('Varka', 'On-Field Carry');
assert.equal(varka[0].key, 'GestOfTheMightyWolf', 'Varka #1 should be Gest of the Mighty Wolf');
assert.equal(varka[0].isSignature, true);

const nicole = rankFor('Nicole', 'Quickswap Support');
assert.equal(nicole[0].key, 'AngelosHeptades', "Nicole #1 should be Angelos' Heptades");
assert.equal(nicole[0].isSignature, true);

const neuv = rankFor('Neuvillette', 'On-Field Carry');
assert.equal(neuv[0].key, 'TomeOfTheEternalFlow', 'Neuvillette #1 should be Tome of the Eternal Flow');

const wrio = rankFor('Wriothesley', 'On-Field Carry');
const wrioSigIdx = wrio.findIndex((w) => w.key === 'CashflowSupervision');
assert.ok(wrioSigIdx >= 0 && wrioSigIdx < 3, `Wriothesley sig should rank Top 3 (got #${wrioSigIdx + 1})`);

const furina = rankFor('Furina', 'Off-Field Sub-DPS');
const furinaSigIdx = furina.findIndex((w) => w.key === 'SplendorOfTranquilWaters');
assert.ok(furinaSigIdx >= 0 && furinaSigIdx < 3, `Furina sig should rank Top 3 (got #${furinaSigIdx + 1})`);

const zhongli = rankFor('Zhongli', 'Quickswap Support');
const zhongliSig = zhongli.find((w) => w.key === 'VortexVanquisher');
assert.ok(zhongliSig && zhongliSig.score < 0 && zhongliSig.signatureNote, 'Zhongli Vortex Vanquisher should remain penalized with mismatch note');

console.log('weapon-ranking-audit.test.js: all blind audit assertions passed!');
